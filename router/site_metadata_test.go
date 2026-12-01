package router

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/net/html"
)

func TestSiteMetadataEscapesConfigurationAndReplacesDefaults(t *testing.T) {
	name, subtitle := common.SystemName, common.SystemSubtitle
	description, seo, keywords := common.SystemDescription, common.SeoDescription, common.SeoKeywords
	t.Cleanup(func() {
		common.SystemName, common.SystemSubtitle = name, subtitle
		common.SystemDescription, common.SeoDescription, common.SeoKeywords = description, seo, keywords
	})
	common.SystemName = "Example & API"
	common.SystemSubtitle = `Build <better> $1`
	common.SystemDescription = "Fallback description"
	common.SeoDescription = `Search "preview" <script>alert(1)</script>`
	common.SeoKeywords = `AI, API, "quotes"`
	template := []byte(`<html><head><title>New API</title><meta name="title" content="New API" /><meta
name="description" content="Old description"><meta name="keywords" content="old"></head><body></body></html>`)
	page := string(renderIndexPage(template, "/"))
	otherPage := string(renderIndexPage(template, "/pricing"))
	assert.Contains(t, otherPage, "<title>Example &amp; API</title>")
	assert.NotContains(t, otherPage, "Build &lt;better&gt;")
	assert.NotContains(t, page, "Old description")
	assert.NotContains(t, page, "<script>")
	document, err := html.Parse(strings.NewReader(page))
	require.NoError(t, err)
	metas := map[string][]string{}
	var title string
	var visit func(*html.Node)
	visit = func(node *html.Node) {
		if node.Type == html.ElementNode && node.Data == "title" && node.FirstChild != nil {
			title = node.FirstChild.Data
		}
		if node.Type == html.ElementNode && node.Data == "meta" {
			var key, value string
			for _, attribute := range node.Attr {
				if attribute.Key == "name" || attribute.Key == "property" {
					key = attribute.Val
				}
				if attribute.Key == "content" {
					value = attribute.Val
				}
			}
			metas[key] = append(metas[key], value)
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(document)
	assert.Equal(t, "Example & API - Build <better> $1", title)
	assert.Equal(t, []string{common.SeoDescription}, metas["description"])
	assert.Equal(t, []string{common.SeoDescription}, metas["og:description"])
	assert.Equal(t, []string{common.SeoKeywords}, metas["keywords"])
	common.SeoDescription = ""
	assert.Contains(t, string(renderIndexPage(template, "/")), `name="description" content="Fallback description"`)
	common.SystemDescription = ""
	common.SeoKeywords = ""
	page = string(renderIndexPage(template, "/"))
	assert.Contains(t, page, `name="description" content="Unified AI API gateway and admin dashboard."`)
	assert.Contains(t, page, `name="keywords" content=""`)
}
