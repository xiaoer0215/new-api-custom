package model

import (
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"

	"github.com/glebarez/sqlite"
	"gorm.io/driver/clickhouse"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var commonGroupCol string
var commonKeyCol string
var commonTrueVal string
var commonFalseVal string

var logKeyCol string
var logGroupCol string

// jsonScanBytes 归一化 json 列的驱动返回值:不同驱动/协议模式下同一列可能
// 以 []byte 或 string 返回,静默丢弃 string 会导致字段被清零而不报错。
func jsonScanBytes(value any) []byte {
	switch v := value.(type) {
	case []byte:
		return v
	case string:
		return []byte(v)
	default:
		return nil
	}
}

func initCol() {
	// init common column names
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		commonGroupCol = `"group"`
		commonKeyCol = `"key"`
		commonTrueVal = "true"
		commonFalseVal = "false"
	} else {
		commonGroupCol = "`group`"
		commonKeyCol = "`key`"
		commonTrueVal = "1"
		commonFalseVal = "0"
	}
	switch common.LogDatabaseType() {
	case common.DatabaseTypePostgreSQL:
		logGroupCol = `"group"`
		logKeyCol = `"key"`
	default:
		logGroupCol = "`group`"
		logKeyCol = "`key`"
	}
}

var DB *gorm.DB

var LOG_DB *gorm.DB

func createRootAccountIfNeed() error {
	var user User
	//if user.Status != common.UserStatusEnabled {
	if err := DB.First(&user).Error; err != nil {
		common.SysLog(common.LogText("no user exists, create a root user for you: username is root, password is 123456"))
		hashedPassword, err := common.Password2Hash("123456")
		if err != nil {
			return err
		}
		rootUser := User{
			Username:    "root",
			Password:    hashedPassword,
			Role:        common.RoleRootUser,
			Status:      common.UserStatusEnabled,
			DisplayName: "Root User",
			AccessToken: nil,
			Quota:       100000000,
		}
		DB.Create(&rootUser)
	}
	return nil
}

func CheckSetup() {
	setup := GetSetup()
	if setup == nil {
		// No setup record exists, check if we have a root user
		if RootUserExists() {
			common.SysLog(common.LogText("system is not initialized, but root user exists"))
			// Create setup record
			newSetup := Setup{
				Version:       common.Version,
				InitializedAt: time.Now().Unix(),
			}
			err := DB.Create(&newSetup).Error
			if err != nil {
				common.SysLog(common.LogText("failed to create setup record: %s", err.Error()))
			}
			constant.Setup = true
		} else {
			common.SysLog(common.LogText("system is not initialized and no root user exists"))
			constant.Setup = false
		}
	} else {
		// Setup record exists, system is initialized
		common.SysLog(common.LogText("system is already initialized at: %s", time.Unix(setup.InitializedAt, 0).String()))
		constant.Setup = true
	}
}

func isClickHouseDSN(dsn string) bool {
	return strings.HasPrefix(dsn, "clickhouse://") ||
		strings.HasPrefix(dsn, "tcp://") ||
		strings.HasPrefix(dsn, "http://") ||
		strings.HasPrefix(dsn, "https://")
}

func normalizeClickHouseDSN(dsn string) string {
	parsed, err := url.Parse(dsn)
	if err != nil || parsed.Scheme != "https" {
		return dsn
	}
	query := parsed.Query()
	if _, ok := query["secure"]; !ok {
		query.Set("secure", "true")
		parsed.RawQuery = query.Encode()
	}
	return parsed.String()
}

func chooseDB(envName string, isLog bool) (*gorm.DB, common.DatabaseType, error) {
	dsn := os.Getenv(envName)
	if dsn != "" {
		if isClickHouseDSN(dsn) {
			if !isLog {
				return nil, "", fmt.Errorf("%s does not support ClickHouse; use SQLite, MySQL, or PostgreSQL for the primary database and LOG_SQL_DSN for ClickHouse logs", envName)
			}
			common.SysLog(common.LogText("using ClickHouse as log database"))
			dialect := clickHouseDialector{&clickhouse.Dialector{Config: &clickhouse.Config{DSN: normalizeClickHouseDSN(dsn)}}}
			db, err := openDatabase(dialect, false)
			return db, common.DatabaseTypeClickHouse, err
		}
		if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
			// Use PostgreSQL
			common.SysLog(common.LogText("using PostgreSQL as database"))
			// 同时关闭 pgx 隐式与 GORM 显式预处理语句:命名 prepared statement 与
			// 事务池代理(PgBouncer/Neon/Supabase)不兼容,会触发 FATAL 08P01/42P05。
			db, err := openDatabase(postgresMigrationDialector{postgres.Dialector{Config: &postgres.Config{
				DSN:                  dsn,
				PreferSimpleProtocol: true,
			}}}, false)
			return db, common.DatabaseTypePostgreSQL, err
		}
		if strings.HasPrefix(dsn, "local") {
			common.SysLog(common.LogText("SQL_DSN not set, using SQLite as database"))
			db, err := openDatabase(sqliteDialector{sqlite.Dialector{DSN: common.SQLitePath}}, true)
			return db, common.DatabaseTypeSQLite, err
		}
		// Use MySQL
		common.SysLog(common.LogText("using MySQL as database"))
		// check parseTime
		if !strings.Contains(dsn, "parseTime") {
			if strings.Contains(dsn, "?") {
				dsn += "&parseTime=true"
			} else {
				dsn += "?parseTime=true"
			}
		}
		db, err := openDatabase(mysqlMigrationDialector{mysql.Dialector{Config: &mysql.Config{DSN: dsn}}}, true)
		return db, common.DatabaseTypeMySQL, err
	}
	// Use SQLite
	common.SysLog(common.LogText("SQL_DSN not set, using SQLite as database"))
	db, err := openDatabase(sqliteDialector{sqlite.Dialector{DSN: common.SQLitePath}}, true)
	return db, common.DatabaseTypeSQLite, err
}

func InitDB() (err error) {
	db, dbType, err := chooseDB("SQL_DSN", false)
	if err == nil {
		common.SetMainDatabaseType(dbType)
		if os.Getenv("LOG_SQL_DSN") == "" {
			common.SetLogDatabaseType(dbType)
		}
		initCol()
		if common.DebugEnabled {
			db = db.Debug()
		}
		DB = db
		if err := ensureUserQuotaColumns(DB, common.MainDatabaseType()); err != nil {
			return err
		}
		// MySQL charset/collation startup check: ensure Chinese-capable charset
		if common.UsingMainDatabase(common.DatabaseTypeMySQL) {
			if err := checkMySQLChineseSupport(DB); err != nil {
				panic(err)
			}
		}
		sqlDB, err := DB.DB()
		if err != nil {
			return err
		}
		sqlDB.SetMaxIdleConns(common.GetEnvOrDefault("SQL_MAX_IDLE_CONNS", 100))
		sqlDB.SetMaxOpenConns(common.GetEnvOrDefault("SQL_MAX_OPEN_CONNS", 1000))
		sqlDB.SetConnMaxLifetime(time.Second * time.Duration(common.GetEnvOrDefault("SQL_MAX_LIFETIME", 60)))

		if !common.IsMasterNode {
			if err := EnsureLegacyAccessTokenRetireAt(common.GetTimestamp()); err != nil {
				common.SysError(common.LogText("initialize legacy access token deadline: %s", err.Error()))
			}
			return nil
		}
		if common.UsingMainDatabase(common.DatabaseTypeMySQL) {
			//_, _ = sqlDB.Exec("ALTER TABLE channels MODIFY model_mapping TEXT;") // TODO: delete this line when most users have upgraded
		}
		common.SysLog("database migration started")
		err = migrateDB()
		return err
	} else {
		common.FatalLog(err)
	}
	return err
}

func InitLogDB() (err error) {
	if os.Getenv("LOG_SQL_DSN") == "" {
		LOG_DB = DB
		common.SetLogDatabaseType(common.MainDatabaseType())
		initCol()
		if common.IsMasterNode {
			return MigrateAuditLogs()
		}
		return
	}
	db, dbType, err := chooseDB("LOG_SQL_DSN", true)
	if err == nil {
		common.SetLogDatabaseType(dbType)
		initCol()
		if common.DebugEnabled {
			db = db.Debug()
		}
		LOG_DB = db
		// If log DB is MySQL, also ensure Chinese-capable charset
		if common.UsingLogDatabase(common.DatabaseTypeMySQL) {
			if err := checkMySQLChineseSupport(LOG_DB); err != nil {
				panic(err)
			}
		}
		sqlDB, err := LOG_DB.DB()
		if err != nil {
			return err
		}
		sqlDB.SetMaxIdleConns(common.GetEnvOrDefault("SQL_MAX_IDLE_CONNS", 100))
		sqlDB.SetMaxOpenConns(common.GetEnvOrDefault("SQL_MAX_OPEN_CONNS", 1000))
		sqlDB.SetConnMaxLifetime(time.Second * time.Duration(common.GetEnvOrDefault("SQL_MAX_LIFETIME", 60)))

		if !common.IsMasterNode {
			return nil
		}
		common.SysLog(common.LogText("database migration started"))
		err = migrateLOGDB()
		return err
	} else {
		common.FatalLog(err)
	}
	return err
}

var userQuotaColumns = []string{"quota", "used_quota", "aff_quota", "aff_history"}

func ensureUserQuotaColumns(db *gorm.DB, dbType common.DatabaseType) error {
	if common.GetEnvOrDefaultBool("SKIP_64BIT_QUOTA_SCHEMA_CHECK", false) {
		common.SysLog(common.LogText("SKIP_64BIT_QUOTA_SCHEMA_CHECK=true; skipping user quota schema check"))
		return nil
	}
	if db == nil || dbType == common.DatabaseTypeSQLite {
		return nil
	}
	if !db.Migrator().HasTable(&User{}) {
		return nil
	}
	columnTypes, err := db.Migrator().ColumnTypes(&User{})
	if err != nil {
		return fmt.Errorf("failed to inspect users schema: %w", err)
	}
	for _, expected := range userQuotaColumns {
		for _, actual := range columnTypes {
			if !strings.EqualFold(actual.Name(), expected) {
				continue
			}
			dataType := actual.DatabaseTypeName()
			if !is64BitIntegerType(dbType, dataType) {
				return fmt.Errorf("users.%s uses %s; 32-bit is not supported", expected, dataType)
			}
		}
	}
	return nil
}
func is64BitIntegerType(dbType common.DatabaseType, dataType string) bool {
	normalized := strings.ToLower(strings.TrimSpace(dataType))
	switch dbType {
	case common.DatabaseTypeMySQL:
		return normalized == "bigint" || normalized == "unsigned bigint" || normalized == "bigint unsigned"
	case common.DatabaseTypePostgreSQL:
		return normalized == "bigint" || normalized == "int8"
	default:
		return false
	}
}

func migrateDB() error {
	if err := migrateTokenKeyUniqueness(DB); err != nil {
		return err
	}
	if err := migratePrefillGroupUniqueness(DB); err != nil {
		return err
	}
	// Migrate price_amount column from float/double to decimal for existing tables
	migrateSubscriptionPlanPriceAmount()
	// Migrate model_limits column from varchar to text for existing tables
	if err := migrateTokenModelLimitsToText(); err != nil {
		return err
	}
	if err := migrateOptionPrimaryKey(DB); err != nil {
		common.SysError("failed to migrate options primary key: " + err.Error())
	}

	models := []struct {
		name  string
		value interface{}
	}{
		{"Channel", &Channel{}},
		{"UpstreamBalanceSample", &UpstreamBalanceSample{}},
		{"Sub2APIUsageCheckpoint", &Sub2APIUsageCheckpoint{}},
		{"Sub2APIUsageGroupCheckpoint", &Sub2APIUsageGroupCheckpoint{}},
		{"Sub2APIUsageCostBatch", &Sub2APIUsageCostBatch{}},
		{"Sub2APIUsageUnallocatedInterval", &Sub2APIUsageUnallocatedInterval{}},
		{"OpenAIUsageCheckpoint", &OpenAIUsageCheckpoint{}},
		{"OpenAIUsageUnallocatedInterval", &OpenAIUsageUnallocatedInterval{}},
		{"ObservedUpstreamRate", &ObservedUpstreamRate{}},
		{"DispatchPriceState", &DispatchPriceState{}},
		{"DispatchHistoryEvent", &DispatchHistoryEvent{}},
		{"AccountNotificationSettings", &AccountNotificationSettings{}},
		{"AccountReminder", &AccountReminder{}},
		{"OpsAlertSettings", &OpsAlertSettings{}},
		{"OpsAlert", &OpsAlert{}},
		{"AutomationRule", &AutomationRule{}},
		{"AutomationExecution", &AutomationExecution{}},
		{"UpstreamLogin", &UpstreamLogin{}},
		{"UpstreamSite", &UpstreamSite{}},
		{"UpstreamSitePreferences", &UpstreamSitePreferences{}},
		{"UpstreamNews", &UpstreamNews{}},
		{"UpstreamAlertRule", &UpstreamAlertRule{}},
		{"UpstreamAlertAck", &UpstreamAlertAck{}},
		{"SecurityAuditConfig", &SecurityAuditConfig{}},
		{"SecurityAuditEvent", &SecurityAuditEvent{}},
		{"SecurityAuditNotification", &SecurityAuditNotification{}},
		{"SecurityAuditJob", &SecurityAuditJob{}},
		{"Token", &Token{}},
		{"User", &User{}},
		{"UserAccessToken", &UserAccessToken{}},
		{"UserSession", &UserSession{}},
		{"SiteVisitIP", &SiteVisitIP{}},
		{"AuthFlow", &AuthFlow{}},
		{"ExternalIdentityClaim", &ExternalIdentityClaim{}},
		{"PasskeyCredential", &PasskeyCredential{}},
		{"Option", &Option{}},
		{"Redemption", &Redemption{}},
		{"RedemptionRestriction", &RedemptionRestriction{}},
		{"RedemptionRiskEvent", &RedemptionRiskEvent{}},
		{"RedemptionWhitelist", &RedemptionWhitelist{}},
		{"Ability", &Ability{}},
		{"Log", &Log{}},
		{"CostMarginWalletDebit", &CostMarginWalletDebit{}},
		{"Midjourney", &Midjourney{}},
		{"TopUp", &TopUp{}},
		{"TopUpRefund", &TopUpRefund{}},
		{"PaymentWhitelistRule", &PaymentWhitelistRule{}},
		{"PaymentWhitelistEntry", &PaymentWhitelistEntry{}},
		{"PaymentWhitelistEvent", &PaymentWhitelistEvent{}},
		{"QuotaData", &QuotaData{}},
		{"Task", &Task{}},
		{"TaskPlugin", &TaskPlugin{}},
		{"Model", &Model{}},
		{"Vendor", &Vendor{}},
		{"PrefillGroup", &PrefillGroup{}},
		{"Setup", &Setup{}},
		{"TwoFA", &TwoFA{}},
		{"TwoFABackupCode", &TwoFABackupCode{}},
		{"Checkin", &Checkin{}},
		{"InvitationReward", &InvitationReward{}},
		{"AffiliateWithdrawal", &AffiliateWithdrawal{}},
		{"AffiliateCampaign", &AffiliateCampaign{}},
		{"AffiliateAttribution", &AffiliateAttribution{}},
		{"SubscriptionOrder", &SubscriptionOrder{}},
		{"UserSubscription", &UserSubscription{}},
		{"AdminBatchReceipt", &AdminBatchReceipt{}},
		{"SubscriptionPreConsumeRecord", &SubscriptionPreConsumeRecord{}},
		{"CustomOAuthProvider", &CustomOAuthProvider{}},
		{"UserOAuthBinding", &UserOAuthBinding{}},
		{"PerfMetric", &PerfMetric{}},
		{"UserPerfMetric", &UserPerfMetric{}},
		{"SystemInstance", &SystemInstance{}},
		{"SystemTask", &SystemTask{}},
		{"SystemTaskLock", &SystemTaskLock{}},
		{"QuotaCompensationRun", &QuotaCompensationRun{}},
		{"GroupCompensation", &GroupCompensation{}},
		{"GroupCompensationLease", &GroupCompensationLease{}},
		{"CompensationReceipt", &CompensationReceipt{}},
		{"CasbinRule", &CasbinRule{}},
		{"AuthzRole", &AuthzRole{}},
		{"Ticket", &Ticket{}},
		{"TicketMessage", &TicketMessage{}},
		{"SiteMessage", &SiteMessage{}},
		{"RedPacket", &RedPacket{}},
		{"RedPacketClaim", &RedPacketClaim{}},
		{"SecurityKeyCode", &SecurityKeyCode{}},
		{"SecurityKeyAttempt", &SecurityKeyAttempt{}},
		{"BotProtectionState", &BotProtectionState{}},
		{"ChannelModelMaintenanceLock", &ChannelModelMaintenanceLock{}},
		{"ChannelModelBlock", &ChannelModelBlock{}},
		{"ChannelQualityConfig", &ChannelQualityConfig{}},
		{"ChannelQualityRun", &ChannelQualityRun{}},
		{"ChannelCapability", &ChannelCapability{}},
		{"ChannelChanshuiAudit", &ChannelChanshuiAudit{}},
		{"ChannelChanshuiConfig", &ChannelChanshuiConfig{}},
		{"ChannelChanshuiClock", &ChannelChanshuiClock{}},
		{"ChannelQualityTask", &ChannelQualityTask{}},
		{"ChannelModelReview", &ChannelModelReview{}},
		{"ChannelModelOperation", &ChannelModelOperation{}},
		{"ChannelModelIssueReview", &ChannelModelIssueReview{}},
		{"RedPacketVerificationCode", &RedPacketVerificationCode{}},
		{"MailBroadcastHistory", &MailBroadcastHistory{}},
	}
	for _, item := range models {
		common.SysLog("migrating table: " + item.name)
		if item.name == "InvitationReward" && common.UsingMainDatabase(common.DatabaseTypeSQLite) && DB.Migrator().HasTable("invitation_rewards") {
			continue
		}
		if err := DB.AutoMigrate(item.value); err != nil {
			return fmt.Errorf("auto migrate %s: %w", item.name, err)
		}
	}

	if err := InitializeUserAuthVersions(); err != nil {
		return err
	}
	if err := EnsureLegacyAccessTokenRetireAt(common.GetTimestamp()); err != nil {
		return fmt.Errorf("initialize legacy access token deadline: %w", err)
	}
	if err := InitializeExternalIdentityClaims(); err != nil {
		return err
	}
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		if err := ensureAffiliateCommissionRecordTableSQLite(); err != nil {
			return err
		}
		if err := ensureSubscriptionPlanTableSQLite(); err != nil {
			return err
		}
	} else {
		if err := DB.AutoMigrate(&AffiliateCommissionRecord{}, &SubscriptionPlan{}); err != nil {
			return err
		}
	}
	if err := InitializeAffiliateCommissionLifecycle(); err != nil {
		return err
	}
	if err := addTicketUnreadColumns(); err != nil {
		return err
	}
	if err := addTicketNumberColumn(); err != nil {
		return err
	}
	if err := EnsureTicketNumbers(); err != nil {
		return err
	}
	if err := ensureTicketNumberIndex(); err != nil {
		return err
	}
	if err := EnsureSiteMessagePublicIDs(); err != nil {
		return err
	}
	return nil
}

func migrateDBFast() error {

	var wg sync.WaitGroup

	migrations := []struct {
		model interface{}
		name  string
	}{
		{&SecurityAuditConfig{}, "SecurityAuditConfig"},
		{&SecurityAuditEvent{}, "SecurityAuditEvent"},
		{&SecurityAuditNotification{}, "SecurityAuditNotification"},
		{&SecurityAuditJob{}, "SecurityAuditJob"},
		{&Channel{}, "Channel"},
		{&UpstreamBalanceSample{}, "UpstreamBalanceSample"},
		{&Sub2APIUsageCheckpoint{}, "Sub2APIUsageCheckpoint"},
		{&Sub2APIUsageGroupCheckpoint{}, "Sub2APIUsageGroupCheckpoint"},
		{&Sub2APIUsageCostBatch{}, "Sub2APIUsageCostBatch"},
		{&Sub2APIUsageUnallocatedInterval{}, "Sub2APIUsageUnallocatedInterval"},
		{&OpenAIUsageCheckpoint{}, "OpenAIUsageCheckpoint"},
		{&OpenAIUsageUnallocatedInterval{}, "OpenAIUsageUnallocatedInterval"},
		{&ObservedUpstreamRate{}, "ObservedUpstreamRate"},
		{&DispatchPriceState{}, "DispatchPriceState"},
		{&DispatchHistoryEvent{}, "DispatchHistoryEvent"},
		{&AccountNotificationSettings{}, "AccountNotificationSettings"},
		{&AccountReminder{}, "AccountReminder"},
		{&OpsAlertSettings{}, "OpsAlertSettings"},
		{&OpsAlert{}, "OpsAlert"},
		{&AutomationRule{}, "AutomationRule"},
		{&AutomationExecution{}, "AutomationExecution"},
		{&UpstreamLogin{}, "UpstreamLogin"},
		{&UpstreamSite{}, "UpstreamSite"},
		{&UpstreamSitePreferences{}, "UpstreamSitePreferences"},
		{&UpstreamNews{}, "UpstreamNews"},
		{&UpstreamAlertRule{}, "UpstreamAlertRule"},
		{&UpstreamAlertAck{}, "UpstreamAlertAck"},
		{&Token{}, "Token"},
		{&User{}, "User"},
		{&UserAccessToken{}, "UserAccessToken"},
		{&UserSession{}, "UserSession"},
		{&SiteVisitIP{}, "SiteVisitIP"},
		{&AuthFlow{}, "AuthFlow"},
		{&ExternalIdentityClaim{}, "ExternalIdentityClaim"},
		{&PasskeyCredential{}, "PasskeyCredential"},
		{&Option{}, "Option"},
		{&BotProtectionState{}, "BotProtectionState"},
		{&ChannelModelMaintenanceLock{}, "ChannelModelMaintenanceLock"},
		{&ChannelModelBlock{}, "ChannelModelBlock"},
		{&ChannelQualityConfig{}, "ChannelQualityConfig"},
		{&ChannelQualityRun{}, "ChannelQualityRun"},
		{&ChannelCapability{}, "ChannelCapability"},
		{&ChannelChanshuiAudit{}, "ChannelChanshuiAudit"},
		{&ChannelChanshuiConfig{}, "ChannelChanshuiConfig"},
		{&ChannelChanshuiClock{}, "ChannelChanshuiClock"},
		{&ChannelQualityTask{}, "ChannelQualityTask"},
		{&ChannelModelReview{}, "ChannelModelReview"},
		{&ChannelModelOperation{}, "ChannelModelOperation"},
		{&ChannelModelIssueReview{}, "ChannelModelIssueReview"},
		{&Redemption{}, "Redemption"},
		{&RedemptionRestriction{}, "RedemptionRestriction"},
		{&RedemptionRiskEvent{}, "RedemptionRiskEvent"},
		{&RedemptionWhitelist{}, "RedemptionWhitelist"},
		{&Ability{}, "Ability"},
		{&Log{}, "Log"},
		{&CostMarginWalletDebit{}, "CostMarginWalletDebit"},
		{&Midjourney{}, "Midjourney"},
		{&TopUp{}, "TopUp"},
		{&TopUpRefund{}, "TopUpRefund"},
		{&PaymentWhitelistRule{}, "PaymentWhitelistRule"},
		{&PaymentWhitelistEntry{}, "PaymentWhitelistEntry"},
		{&PaymentWhitelistEvent{}, "PaymentWhitelistEvent"},
		{&QuotaData{}, "QuotaData"},
		{&Task{}, "Task"},
		{&TaskPlugin{}, "TaskPlugin"},
		{&Model{}, "Model"},
		{&Vendor{}, "Vendor"},
		{&PrefillGroup{}, "PrefillGroup"},
		{&Setup{}, "Setup"},
		{&TwoFA{}, "TwoFA"},
		{&TwoFABackupCode{}, "TwoFABackupCode"},
		{&Checkin{}, "Checkin"},
		{&InvitationReward{}, "InvitationReward"},
		{&AffiliateWithdrawal{}, "AffiliateWithdrawal"},
		{&AffiliateCampaign{}, "AffiliateCampaign"},
		{&AffiliateAttribution{}, "AffiliateAttribution"},
		{&SubscriptionOrder{}, "SubscriptionOrder"},
		{&UserSubscription{}, "UserSubscription"},
		{&AdminBatchReceipt{}, "AdminBatchReceipt"},
		{&SubscriptionPreConsumeRecord{}, "SubscriptionPreConsumeRecord"},
		{&CustomOAuthProvider{}, "CustomOAuthProvider"},
		{&UserOAuthBinding{}, "UserOAuthBinding"},
		{&PerfMetric{}, "PerfMetric"},
		{&UserPerfMetric{}, "UserPerfMetric"},
		{&SystemInstance{}, "SystemInstance"},
		{&SystemTask{}, "SystemTask"},
		{&SystemTaskLock{}, "SystemTaskLock"},
		{&QuotaCompensationRun{}, "QuotaCompensationRun"},
		{&GroupCompensation{}, "GroupCompensation"},
		{&GroupCompensationLease{}, "GroupCompensationLease"},
		{&CompensationReceipt{}, "CompensationReceipt"},
		{&Ticket{}, "Ticket"},
		{&TicketMessage{}, "TicketMessage"},
		{&SiteMessage{}, "SiteMessage"},
		{&MailBroadcastHistory{}, "MailBroadcastHistory"},
	}
	if !common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		migrations = append(migrations, struct {
			model interface{}
			name  string
		}{&AffiliateCommissionRecord{}, "AffiliateCommissionRecord"})
	}
	// 鍔ㄦ€佽绠梞igration鏁伴噺锛岀‘淇漞rrChan缂撳啿鍖鸿冻澶熷ぇ
	errChan := make(chan error, len(migrations))

	for _, m := range migrations {
		wg.Add(1)
		go func(model interface{}, name string) {
			defer wg.Done()
			if err := DB.AutoMigrate(model); err != nil {
				errChan <- fmt.Errorf("failed to migrate %s: %v", name, err)
			}
		}(m.model, m.name)
	}

	// Wait for all migrations to complete
	wg.Wait()
	close(errChan)

	// Check for any errors
	for err := range errChan {
		if err != nil {
			return err
		}
	}
	if err := InitializeUserAuthVersions(); err != nil {
		return err
	}
	if err := EnsureLegacyAccessTokenRetireAt(common.GetTimestamp()); err != nil {
		return fmt.Errorf("initialize legacy access token deadline: %w", err)
	}
	if err := InitializeExternalIdentityClaims(); err != nil {
		return err
	}
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		if err := ensureAffiliateCommissionRecordTableSQLite(); err != nil {
			return err
		}
		if err := ensureSubscriptionPlanTableSQLite(); err != nil {
			return err
		}
	} else {
		if err := DB.AutoMigrate(&SubscriptionPlan{}); err != nil {
			return err
		}
	}
	if err := InitializeAffiliateCommissionLifecycle(); err != nil {
		return err
	}
	if err := addTicketUnreadColumns(); err != nil {
		return err
	}
	if err := addTicketNumberColumn(); err != nil {
		return err
	}
	if err := EnsureTicketNumbers(); err != nil {
		return err
	}
	if err := ensureTicketNumberIndex(); err != nil {
		return err
	}
	if err := EnsureSiteMessagePublicIDs(); err != nil {
		return err
	}
	common.SysLog("database migrated")
	return nil
}

func migrateLOGDB() error {
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		return migrateClickHouseLogDB()
	}
	return LOG_DB.AutoMigrate(&Log{}, &CostMarginWalletDebit{})
}

func migrateClickHouseLogDB() error {
	ttlDays := clickHouseLogTTLDays()
	if err := LOG_DB.Exec(clickHouseLogCreateTableSQL(ttlDays)).Error; err != nil {
		return err
	}
	return syncClickHouseLogTTL(ttlDays)
}

func clickHouseLogTTLDays() int {
	ttlDays := common.GetEnvOrDefault("LOG_SQL_CLICKHOUSE_TTL_DAYS", 0)
	if ttlDays <= 0 {
		return 0
	}
	if ttlDays < MinimumLogRetentionDays {
		return MinimumLogRetentionDays
	}
	return ttlDays
}

func clickHouseLogTTLExpression(ttlDays int) string {
	if ttlDays <= 0 {
		return ""
	}
	return fmt.Sprintf("toDateTime(created_at) + INTERVAL %d DAY DELETE", ttlDays)
}

func clickHouseLogTTLClause(ttlDays int) string {
	expression := clickHouseLogTTLExpression(ttlDays)
	if expression == "" {
		return ""
	}
	return "\nTTL " + expression
}

func clickHouseLogCreateTableSQL(ttlDays int) string {
	return fmt.Sprintf(`
CREATE TABLE IF NOT EXISTS logs (
	id Int64 DEFAULT 0,
	user_id Int32 DEFAULT 0,
	created_at Int64 DEFAULT 0,
	type Int32 DEFAULT 0,
	content String DEFAULT '',
	username String DEFAULT '',
	token_name String DEFAULT '',
	model_name String DEFAULT '',
	quota Int32 DEFAULT 0,
	prompt_tokens Int32 DEFAULT 0,
	completion_tokens Int32 DEFAULT 0,
	use_time Int32 DEFAULT 0,
	is_stream UInt8 DEFAULT 0,
	channel_id Int32 DEFAULT 0,
	token_id Int32 DEFAULT 0,
	`+"`group`"+` String DEFAULT '',
	ip String DEFAULT '',
	request_id String DEFAULT '',
	upstream_request_id String DEFAULT '',
	other String DEFAULT ''
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(toDateTime(created_at))
ORDER BY (created_at, request_id)%s`, clickHouseLogTTLClause(ttlDays))
}

func syncClickHouseLogTTL(ttlDays int) error {
	expression := clickHouseLogTTLExpression(ttlDays)
	if expression != "" {
		return LOG_DB.Exec("ALTER TABLE logs MODIFY TTL " + expression).Error
	}

	hasTTL, err := clickHouseLogTableHasTTL()
	if err != nil {
		return err
	}
	if !hasTTL {
		return nil
	}
	return LOG_DB.Exec("ALTER TABLE logs REMOVE TTL").Error
}

func clickHouseLogTableHasTTL() (bool, error) {
	var createTableSQL string
	if err := LOG_DB.Raw("SHOW CREATE TABLE logs").Scan(&createTableSQL).Error; err != nil {
		return false, err
	}
	return clickHouseCreateTableHasTTL(createTableSQL), nil
}

func clickHouseCreateTableHasTTL(createTableSQL string) bool {
	upperSQL := strings.ToUpper(createTableSQL)
	return strings.Contains(upperSQL, "\nTTL ") || strings.Contains(upperSQL, " TTL ")
}

type sqliteColumnDef struct {
	Name string
	DDL  string
}

func ensureAffiliateCommissionRecordTableSQLite() error {
	if !common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return nil
	}
	tableName := "affiliate_commission_records"
	if !DB.Migrator().HasTable(tableName) {
		createSQL := `CREATE TABLE ` + "`" + tableName + "`" + ` (
` + "`id`" + ` integer,
` + "`user_id`" + ` integer,
` + "`inviter_id`" + ` integer,
` + "`top_up_id`" + ` integer,
` + "`trade_no`" + ` varchar(255),
` + "`top_up_quota`" + ` integer NOT NULL,
` + "`top_up_money`" + ` decimal(18,6) NOT NULL DEFAULT 0,
` + "`commission_quota`" + ` integer NOT NULL,
` + "`commission_percentage_snapshot`" + ` decimal(10,4) NOT NULL,
` + "`created_at`" + ` integer,
PRIMARY KEY (` + "`id`" + `)
)`
		if err := DB.Exec(createSQL).Error; err != nil {
			return err
		}
	}
	if !DB.Migrator().HasColumn(tableName, "top_up_money") {
		if err := DB.Exec("ALTER TABLE `affiliate_commission_records` ADD COLUMN `top_up_money` decimal(18,6) NOT NULL DEFAULT 0").Error; err != nil {
			return err
		}
	}
	if !DB.Migrator().HasColumn(tableName, "commission_kind") {
		if err := DB.Exec("ALTER TABLE affiliate_commission_records ADD COLUMN commission_kind varchar(16)").Error; err != nil {
			return err
		}
	}
	for _, column := range []sqliteColumnDef{
		{Name: "state", DDL: "state varchar(16) NOT NULL DEFAULT 'available'"},
		{Name: "available_at", DDL: "available_at bigint NOT NULL DEFAULT 0"},
		{Name: "released_at", DDL: "released_at bigint NOT NULL DEFAULT 0"},
		{Name: "original_paid_cents", DDL: "original_paid_cents bigint NOT NULL DEFAULT 0"},
		{Name: "reversed_quota", DDL: "reversed_quota bigint NOT NULL DEFAULT 0"},
	} {
		if !DB.Migrator().HasColumn(tableName, column.Name) {
			if err := DB.Exec("ALTER TABLE affiliate_commission_records ADD COLUMN " + column.DDL).Error; err != nil {
				return err
			}
		}
	}
	indexes := []string{
		"CREATE INDEX IF NOT EXISTS `idx_affiliate_commission_records_user_id` ON `affiliate_commission_records`(`user_id`)",
		"CREATE INDEX IF NOT EXISTS idx_affiliate_commission_records_release ON affiliate_commission_records(inviter_id, state, available_at)",
		"CREATE INDEX IF NOT EXISTS `idx_affiliate_commission_records_inviter_id` ON `affiliate_commission_records`(`inviter_id`)",
		"CREATE INDEX IF NOT EXISTS `idx_affiliate_commission_records_top_up_id` ON `affiliate_commission_records`(`top_up_id`)",
		"CREATE UNIQUE INDEX IF NOT EXISTS `idx_affiliate_commission_records_trade_no` ON `affiliate_commission_records`(`trade_no`)",
	}
	for _, sql := range indexes {
		if err := DB.Exec(sql).Error; err != nil {
			return err
		}
	}
	return nil
}

func ensureSubscriptionPlanTableSQLite() error {
	if !common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return nil
	}
	tableName := "subscription_plans"
	if !DB.Migrator().HasTable(tableName) {
		createSQL := `CREATE TABLE ` + "`" + tableName + "`" + ` (
` + "`id`" + ` integer,
` + "`title`" + ` varchar(128) NOT NULL,
` + "`deleted_at`" + ` datetime,
` + "`subtitle`" + ` varchar(255) DEFAULT '',
` + "`price_amount`" + ` decimal(10,6) NOT NULL,
` + "`currency`" + ` varchar(8) NOT NULL DEFAULT 'USD',
` + "`duration_unit`" + ` varchar(16) NOT NULL DEFAULT 'month',
` + "`duration_value`" + ` integer NOT NULL DEFAULT 1,
` + "`custom_seconds`" + ` bigint NOT NULL DEFAULT 0,
` + "`enabled`" + ` numeric DEFAULT 1,
` + "`sort_order`" + ` integer DEFAULT 0,
` + "`show_in_member_upgrade`" + ` numeric DEFAULT 0,
` + "`allow_balance_pay`" + ` numeric DEFAULT 1,
` + "`allow_wallet_overflow`" + ` numeric DEFAULT 1,
` + "`stripe_price_id`" + ` varchar(128) DEFAULT '',
` + "`creem_product_id`" + ` varchar(128) DEFAULT '',
` + "`waffo_pancake_product_id`" + ` varchar(128) DEFAULT '',
` + "`max_purchase_per_user`" + ` integer DEFAULT 0,
` + "`upgrade_group`" + ` varchar(64) DEFAULT '',
` + "`downgrade_group`" + ` varchar(64) DEFAULT '',
` + "`total_amount`" + ` bigint NOT NULL DEFAULT 0,
` + "`quota_reset_period`" + ` varchar(16) DEFAULT 'never',
` + "`quota_reset_custom_seconds`" + ` bigint DEFAULT 0,
` + "`created_at`" + ` bigint,
` + "`updated_at`" + ` bigint,
PRIMARY KEY (` + "`id`" + `)
)`
		return DB.Exec(createSQL).Error
	}
	var cols []struct {
		Name string `gorm:"column:name"`
	}
	if err := DB.Raw("PRAGMA table_info(`" + tableName + "`)").Scan(&cols).Error; err != nil {
		return err
	}
	existing := make(map[string]struct{}, len(cols))
	for _, c := range cols {
		existing[c.Name] = struct{}{}
	}
	required := []sqliteColumnDef{
		{Name: "title", DDL: "`title` varchar(128) NOT NULL"},
		{Name: "deleted_at", DDL: "`deleted_at` datetime"},
		{Name: "subtitle", DDL: "`subtitle` varchar(255) DEFAULT ''"},
		{Name: "price_amount", DDL: "`price_amount` decimal(10,6) NOT NULL"},
		{Name: "currency", DDL: "`currency` varchar(8) NOT NULL DEFAULT 'USD'"},
		{Name: "duration_unit", DDL: "`duration_unit` varchar(16) NOT NULL DEFAULT 'month'"},
		{Name: "duration_value", DDL: "`duration_value` integer NOT NULL DEFAULT 1"},
		{Name: "custom_seconds", DDL: "`custom_seconds` bigint NOT NULL DEFAULT 0"},
		{Name: "enabled", DDL: "`enabled` numeric DEFAULT 1"},
		{Name: "sort_order", DDL: "`sort_order` integer DEFAULT 0"},
		{Name: "show_in_member_upgrade", DDL: "`show_in_member_upgrade` numeric DEFAULT 0"},
		{Name: "allow_balance_pay", DDL: "`allow_balance_pay` numeric DEFAULT 1"},
		{Name: "allow_wallet_overflow", DDL: "`allow_wallet_overflow` numeric DEFAULT 1"},
		{Name: "stripe_price_id", DDL: "`stripe_price_id` varchar(128) DEFAULT ''"},
		{Name: "creem_product_id", DDL: "`creem_product_id` varchar(128) DEFAULT ''"},
		{Name: "waffo_pancake_product_id", DDL: "`waffo_pancake_product_id` varchar(128) DEFAULT ''"},
		{Name: "max_purchase_per_user", DDL: "`max_purchase_per_user` integer DEFAULT 0"},
		{Name: "upgrade_group", DDL: "`upgrade_group` varchar(64) DEFAULT ''"},
		{Name: "downgrade_group", DDL: "`downgrade_group` varchar(64) DEFAULT ''"},
		{Name: "total_amount", DDL: "`total_amount` bigint NOT NULL DEFAULT 0"},
		{Name: "quota_reset_period", DDL: "`quota_reset_period` varchar(16) DEFAULT 'never'"},
		{Name: "quota_reset_custom_seconds", DDL: "`quota_reset_custom_seconds` bigint DEFAULT 0"},
		{Name: "created_at", DDL: "`created_at` bigint"},
		{Name: "updated_at", DDL: "`updated_at` bigint"},
	}
	for _, col := range required {
		if _, ok := existing[col.Name]; ok {
			continue
		}
		if err := DB.Exec("ALTER TABLE `" + tableName + "` ADD COLUMN " + col.DDL).Error; err != nil {
			return err
		}
	}
	return nil
}

type manualColumnDef struct {
	table string
	col   string
	ddl   string
}

func countTableColumn(table string, col string) (int64, error) {
	var count int64
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return count, DB.Raw("SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?", table, col).Scan(&count).Error
	}
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		return count, DB.Raw("SELECT COUNT(*) FROM information_schema.columns WHERE table_name = ? AND column_name = ?", table, col).Scan(&count).Error
	}
	return count, DB.Raw("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?", table, col).Scan(&count).Error
}

func countTableIndex(table string, indexName string) (int64, error) {
	var count int64
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return count, DB.Raw("SELECT COUNT(*) FROM pragma_index_list(?) WHERE name = ?", table, indexName).Scan(&count).Error
	}
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		return count, DB.Raw("SELECT COUNT(*) FROM pg_indexes WHERE tablename = ? AND indexname = ?", table, indexName).Scan(&count).Error
	}
	return count, DB.Raw("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?", table, indexName).Scan(&count).Error
}

func addManualColumns(cols []manualColumnDef) error {
	for _, tc := range cols {
		if !DB.Migrator().HasTable(tc.table) {
			continue
		}
		count, err := countTableColumn(tc.table, tc.col)
		if err != nil {
			return err
		}
		if count > 0 {
			continue
		}
		tableName := "`" + tc.table + "`"
		if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
			tableName = `"` + tc.table + `"`
		}
		if err := DB.Exec("ALTER TABLE " + tableName + " ADD COLUMN " + tc.ddl).Error; err != nil {
			return fmt.Errorf("alter %s add %s: %w", tc.table, tc.col, err)
		}
	}
	return nil
}

func addTicketUnreadColumns() error {
	cols := []manualColumnDef{
		{"tickets", "user_unread", "`user_unread` tinyint(1) NOT NULL DEFAULT 0"},
		{"tickets", "admin_unread", "`admin_unread` tinyint(1) NOT NULL DEFAULT 0"},
	}
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		cols = []manualColumnDef{
			{"tickets", "user_unread", `"user_unread" boolean NOT NULL DEFAULT false`},
			{"tickets", "admin_unread", `"admin_unread" boolean NOT NULL DEFAULT false`},
		}
	}
	return addManualColumns(cols)
}

func addTicketNumberColumn() error {
	ddl := "`ticket_no` varchar(8) NOT NULL DEFAULT ''"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		ddl = `"ticket_no" varchar(8) NOT NULL DEFAULT ''`
	}
	return addManualColumns([]manualColumnDef{{"tickets", "ticket_no", ddl}})
}

func ensureTicketNumberIndex() error {
	if !DB.Migrator().HasTable("tickets") {
		return nil
	}
	indexCount, err := countTableIndex("tickets", "idx_tickets_ticket_no")
	if err != nil {
		return err
	}
	if indexCount > 0 {
		return nil
	}
	return DB.Exec("CREATE UNIQUE INDEX idx_tickets_ticket_no ON tickets(ticket_no)").Error
}

// migrateTokenModelLimitsToText migrates model_limits column from varchar(1024) to text
// This is safe to run multiple times - it checks the column type first
func migrateTokenModelLimitsToText() error {
	// SQLite uses type affinity, so TEXT and VARCHAR are effectively the same 鈥?no migration needed
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return nil
	}

	tableName := "tokens"
	columnName := "model_limits"

	if !DB.Migrator().HasTable(tableName) {
		return nil
	}

	if !DB.Migrator().HasColumn(&Token{}, columnName) {
		return nil
	}

	var alterSQL string
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		var dataType string
		if err := DB.Raw(`SELECT data_type FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?`,
			tableName, columnName).Scan(&dataType).Error; err != nil {
			common.SysLog(fmt.Sprintf("Warning: failed to query metadata for %s.%s: %v", tableName, columnName, err))
		} else if dataType == "text" {
			return nil
		}
		alterSQL = fmt.Sprintf(`ALTER TABLE %s ALTER COLUMN %s TYPE text`, tableName, columnName)
	} else if common.UsingMainDatabase(common.DatabaseTypeMySQL) {
		var columnType string
		if err := DB.Raw(`SELECT COLUMN_TYPE FROM information_schema.columns
				WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
			tableName, columnName).Scan(&columnType).Error; err != nil {
			common.SysLog(fmt.Sprintf("Warning: failed to query metadata for %s.%s: %v", tableName, columnName, err))
		} else if strings.ToLower(columnType) == "text" {
			return nil
		}
		alterSQL = fmt.Sprintf("ALTER TABLE %s MODIFY COLUMN %s text", tableName, columnName)
	} else {
		return nil
	}

	if alterSQL != "" {
		if err := DB.Exec(alterSQL).Error; err != nil {
			return fmt.Errorf("failed to migrate %s.%s to text: %w", tableName, columnName, err)
		}
		common.SysLog(fmt.Sprintf("Successfully migrated %s.%s to text", tableName, columnName))
	}
	return nil
}

// migrateSubscriptionPlanPriceAmount migrates price_amount column from float/double to decimal(10,6)
// This is safe to run multiple times - it checks the column type first
func migrateSubscriptionPlanPriceAmount() {
	// SQLite doesn't support ALTER COLUMN, and its type affinity handles this automatically
	// Skip early to avoid GORM parsing the existing table DDL which may cause issues
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		return
	}

	tableName := "subscription_plans"
	columnName := "price_amount"

	// Check if table exists first
	if !DB.Migrator().HasTable(tableName) {
		return
	}

	// Check if column exists
	if !DB.Migrator().HasColumn(&SubscriptionPlan{}, columnName) {
		return
	}

	var alterSQL string
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		// PostgreSQL: Check if already decimal/numeric
		var dataType string
		if err := DB.Raw(`SELECT data_type FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?`,
			tableName, columnName).Scan(&dataType).Error; err != nil {
			common.SysLog(common.LogText("Warning: failed to query metadata for %s.%s: %v", tableName, columnName, err))
		} else if dataType == "numeric" {
			return // Already decimal/numeric
		}
		alterSQL = fmt.Sprintf(`ALTER TABLE %s ALTER COLUMN %s TYPE decimal(10,6) USING %s::decimal(10,6)`,
			tableName, columnName, columnName)
	} else if common.UsingMainDatabase(common.DatabaseTypeMySQL) {
		// MySQL: Check if already decimal
		var columnType string
		if err := DB.Raw(`SELECT COLUMN_TYPE FROM information_schema.columns
				WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
			tableName, columnName).Scan(&columnType).Error; err != nil {
			common.SysLog(common.LogText("Warning: failed to query metadata for %s.%s: %v", tableName, columnName, err))
		} else if strings.HasPrefix(strings.ToLower(columnType), "decimal") {
			return // Already decimal
		}
		alterSQL = fmt.Sprintf("ALTER TABLE %s MODIFY COLUMN %s decimal(10,6) NOT NULL DEFAULT 0",
			tableName, columnName)
	} else {
		return
	}

	if alterSQL != "" {
		if err := DB.Exec(alterSQL).Error; err != nil {
			common.SysLog(common.LogText("Warning: failed to migrate %s.%s to decimal: %v", tableName, columnName, err))
		} else {
			common.SysLog(common.LogText("Successfully migrated %s.%s to decimal(10,6)", tableName, columnName))
		}
	}
}

func closeDB(db *gorm.DB) error {
	sqlDB, err := db.DB()
	if err != nil {
		return err
	}
	err = sqlDB.Close()
	return err
}

func CloseDB() error {
	if LOG_DB != DB {
		err := closeDB(LOG_DB)
		if err != nil {
			return err
		}
	}
	return closeDB(DB)
}

// checkMySQLChineseSupport ensures the MySQL connection and current schema
// default charset/collation can store Chinese characters. It allows common
// Chinese-capable charsets (utf8mb4, utf8, gbk, big5, gb18030) and panics otherwise.
func checkMySQLChineseSupport(db *gorm.DB) error {
	// 浠呮娴嬶細褰撳墠搴撻粯璁ゅ瓧绗﹂泦/鎺掑簭瑙勫垯 + 鍚勮〃鐨勬帓搴忚鍒欙紙闅愬惈瀛楃闆嗭級

	// Read current schema defaults
	var schemaCharset, schemaCollation string
	err := db.Raw("SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()").Row().Scan(&schemaCharset, &schemaCollation)
	if err != nil {
		return fmt.Errorf("璇诲彇褰撳墠搴撻粯璁ゅ瓧绗﹂泦/鎺掑簭瑙勫垯澶辫触 / Failed to read schema default charset/collation: %v", err)
	}

	toLower := func(s string) string { return strings.ToLower(s) }
	// Allowed charsets that can store Chinese text
	allowedCharsets := map[string]string{
		"utf8mb4": "utf8mb4_",
		"utf8":    "utf8_",
		"gbk":     "gbk_",
		"big5":    "big5_",
		"gb18030": "gb18030_",
	}
	isChineseCapable := func(cs, cl string) bool {
		csLower := toLower(cs)
		clLower := toLower(cl)
		if prefix, ok := allowedCharsets[csLower]; ok {
			if clLower == "" {
				return true
			}
			return strings.HasPrefix(clLower, prefix)
		}
		// 濡傛灉浠呮彁渚涗簡鎺掑簭瑙勫垯锛屽皾璇曟寜鎺掑簭瑙勫垯鍓嶇紑鍒ゆ柇
		for _, prefix := range allowedCharsets {
			if strings.HasPrefix(clLower, prefix) {
				return true
			}
		}
		return false
	}

	// Check MySQL schema charset and collation.
	if !isChineseCapable(schemaCharset, schemaCollation) {
		return fmt.Errorf("current schema charset/collation is not Chinese-capable: schema(%s/%s). Please set to utf8mb4/utf8/gbk/big5/gb18030", schemaCharset, schemaCollation)
	}

	// 2) 鎵€鏈夌墿鐞嗚〃鐨勬帓搴忚鍒欙紙闅愬惈瀛楃闆嗭級蹇呴』鏀寔涓枃
	type tableInfo struct {
		Name      string
		Collation *string
	}
	var tables []tableInfo
	if err := db.Raw("SELECT TABLE_NAME, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'").Scan(&tables).Error; err != nil {
		return fmt.Errorf("璇诲彇琛ㄦ帓搴忚鍒欏け璐?/ Failed to read table collations: %v", err)
	}

	var badTables []string
	for _, t := range tables {
		// NULL 鎴栫┖琛ㄧず缁ф壙搴撻粯璁よ缃紝宸插湪涓婇潰鏍￠獙搴撻粯璁わ紝瑙嗕负閫氳繃
		if t.Collation == nil || *t.Collation == "" {
			continue
		}
		cl := *t.Collation
		// 浠呭嚟鎺掑簭瑙勫垯鍒ゆ柇鏄惁涓枃鍙敤
		ok := false
		lower := strings.ToLower(cl)
		for _, prefix := range allowedCharsets {
			if strings.HasPrefix(lower, prefix) {
				ok = true
				break
			}
		}
		if !ok {
			badTables = append(badTables, fmt.Sprintf("%s(%s)", t.Name, cl))
			if !ok {
				badTables = append(badTables, fmt.Sprintf("%s(%s)", t.Name, cl))
			}
		}

		if len(badTables) > 0 {
			// Limit output count to avoid overly long logs
			maxShow := 20
			shown := badTables
			if len(shown) > maxShow {
				shown = shown[:maxShow]
			}
			return fmt.Errorf(
				"Found tables not Chinese-capable. Please fix their collation/charset. Examples (showing up to %d): %v",
				maxShow, shown,
			)
		}
		return nil
	}
	return nil
}

var (
	lastPingTime time.Time
	pingMutex    sync.Mutex
)

func PingDB() error {
	pingMutex.Lock()
	defer pingMutex.Unlock()

	if time.Since(lastPingTime) < time.Second*10 {
		return nil
	}

	sqlDB, err := DB.DB()
	if err != nil {
		log.Print(common.LogText("Error getting sql.DB from GORM: %v", err))
		return protectDatabaseError(err)
	}

	err = sqlDB.Ping()
	if err != nil {
		log.Print(common.LogText("Error pinging DB: %v", err))
		return protectDatabaseError(err)
	}

	lastPingTime = time.Now()
	common.SysLog(common.LogText("Database pinged successfully"))
	return nil
}
