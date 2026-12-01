package controller

import (
	"archive/zip"
	"bytes"
	"encoding/csv"
	"encoding/xml"
	"errors"
	"io"
	"strconv"
	"strings"
)

// Only cell values are imported; formulas, links and macros are never evaluated.
func redemptionSpreadsheetCSV(source []byte) ([]byte, error) {
	archive, err := zip.NewReader(bytes.NewReader(source), int64(len(source)))
	if err != nil {
		return nil, err
	}
	var sheet, shared []byte
	var expanded uint64
	for _, file := range archive.File {
		if file.Name != "xl/worksheets/sheet1.xml" && file.Name != "xl/sharedStrings.xml" {
			continue
		}
		expanded += file.UncompressedSize64
		if expanded > 8<<20 {
			return nil, errors.New("spreadsheet exceeds size limit")
		}
		reader, err := file.Open()
		if err != nil {
			return nil, err
		}
		data, err := io.ReadAll(io.LimitReader(reader, (8<<20)+1))
		reader.Close()
		if err != nil {
			return nil, err
		}
		if len(data) > 8<<20 {
			return nil, errors.New("spreadsheet exceeds size limit")
		}
		if file.Name == "xl/sharedStrings.xml" {
			shared = data
		} else {
			sheet = data
		}
	}
	if len(sheet) == 0 {
		return nil, errors.New("spreadsheet first worksheet is missing")
	}
	var stringsTable struct {
		Items []struct {
			Text string `xml:"t"`
			Runs []struct {
				Text string `xml:"t"`
			} `xml:"r"`
		} `xml:"si"`
	}
	if len(shared) > 0 {
		if err := xml.Unmarshal(shared, &stringsTable); err != nil {
			return nil, err
		}
	}
	var worksheet struct {
		Rows []struct {
			Cells []struct {
				Reference string  `xml:"r,attr"`
				Type      string  `xml:"t,attr"`
				Value     string  `xml:"v"`
				Formula   *string `xml:"f"`
				Inline    struct {
					Text string `xml:"t"`
				} `xml:"is"`
			} `xml:"c"`
		} `xml:"sheetData>row"`
	}
	if err := xml.Unmarshal(sheet, &worksheet); err != nil {
		return nil, err
	}
	if len(worksheet.Rows) > 1001 {
		return nil, errors.New("spreadsheet exceeds 1000 codes")
	}
	var output bytes.Buffer
	writer := csv.NewWriter(&output)
	for _, row := range worksheet.Rows {
		values := make([]string, 0)
		for _, cell := range row.Cells {
			if cell.Formula != nil {
				return nil, errors.New("spreadsheet formulas are not supported; paste values instead")
			}
			column := 0
			for _, ch := range cell.Reference {
				if ch < 'A' || ch > 'Z' {
					break
				}
				column = column*26 + int(ch-'A') + 1
				if column > 64 {
					return nil, errors.New("spreadsheet exceeds 64 columns")
				}
			}
			if column == 0 {
				return nil, errors.New("invalid spreadsheet cell reference")
			}
			for len(values) < column {
				values = append(values, "")
			}
			value := cell.Value
			switch cell.Type {
			case "s":
				index, err := strconv.Atoi(value)
				if err != nil || index < 0 || index >= len(stringsTable.Items) {
					return nil, errors.New("invalid shared string index")
				}
				entry := stringsTable.Items[index]
				var combined strings.Builder
				combined.WriteString(entry.Text)
				for _, run := range entry.Runs {
					combined.WriteString(run.Text)
				}
				value = combined.String()
			case "inlineStr":
				value = cell.Inline.Text
			}
			values[column-1] = value
		}
		if len(values) > 0 {
			if err := writer.Write(values); err != nil {
				return nil, err
			}
		}
	}
	writer.Flush()
	return output.Bytes(), writer.Error()
}
