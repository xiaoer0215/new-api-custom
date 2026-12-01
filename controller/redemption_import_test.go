package controller

import (
	"archive/zip"
	"bytes"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestRedemptionImportValidatesAndRollsBackWholeBatch(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "import.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	previousDB, previousLog := model.DB, model.LOG_DB
	previousRedis := common.RedisEnabled
	common.RedisEnabled = false
	t.Cleanup(func() { common.RedisEnabled = previousRedis })
	model.DB, model.LOG_DB = db, db
	t.Cleanup(func() { model.DB, model.LOG_DB = previousDB, previousLog; _ = connection.Close() })
	require.NoError(t, db.AutoMigrate(&model.Redemption{}, &model.AuditLog{}, &model.User{}))
	require.NoError(t, db.Create(&model.User{Id: 1, Username: "import-admin", AffCode: "import-admin"}).Error)
	for _, test := range []struct {
		name, input string
		success     bool
		count       int64
	}{
		{"BOM and expiry", "\uFEFFcode,quota,name,expired_time\n01234567890123456789012345678901,100,import,2000000000\n", true, 1},
		{"duplicate rolls back", "code,quota\n01234567890123456789012345678902,100\n01234567890123456789012345678901,100\n", false, 1},
		{"zero quota", "code,quota\n01234567890123456789012345678903,0\n", false, 1},
		{"overflow", "code,quota\n01234567890123456789012345678903,2147483648\n", false, 1},
		{"invalid campaign", "code,quota,restriction_type,campaign,limit_days\n01234567890123456789012345678903,100,1,welcome,0\n", false, 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			var body bytes.Buffer
			writer := multipart.NewWriter(&body)
			file, err := writer.CreateFormFile("file", "codes.csv")
			require.NoError(t, err)
			_, err = file.Write([]byte(test.input))
			require.NoError(t, err)
			require.NoError(t, writer.Close())
			request := httptest.NewRequest(http.MethodPost, "/api/redemption/import", &body)
			request.Header.Set("Content-Type", writer.FormDataContentType())
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Request = request
			context.Set("id", 1)
			ImportRedemptionCSV(context)
			var result struct {
				Success bool `json:"success"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
			assert.Equal(t, test.success, result.Success, response.Body.String())
			var count int64
			require.NoError(t, db.Model(&model.Redemption{}).Count(&count).Error)
			assert.Equal(t, test.count, count)
		})
	}
}

func TestRedemptionSpreadsheetReadsCellsAndRejectsFormulas(t *testing.T) {
	for _, formula := range []bool{false, true} {
		t.Run(fmt.Sprint(formula), func(t *testing.T) {
			var buffer bytes.Buffer
			writer := zip.NewWriter(&buffer)
			file, err := writer.Create("xl/worksheets/sheet1.xml")
			require.NoError(t, err)
			extra := ""
			if formula {
				extra = "<f>1+1</f>"
			}
			_, err = file.Write([]byte(`<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t>code</t></is></c><c r="B1" t="inlineStr"><is><t>quota</t></is></c></row><row><c r="A2" t="inlineStr"><is><t>01234567890123456789012345678901</t></is></c><c r="B2">` + extra + `<v>100</v></c></row></sheetData></worksheet>`))
			require.NoError(t, err)
			require.NoError(t, writer.Close())
			content, err := redemptionSpreadsheetCSV(buffer.Bytes())
			if formula {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, "code,quota\n01234567890123456789012345678901,100", strings.TrimSpace(string(content)))
		})
	}
}
