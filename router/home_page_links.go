package router

import (
	"html"
	"net/url"
	"strings"

	nethtml "golang.org/x/net/html"
)

// Readers without JavaScript can follow external links from the configured home page.
func homePageLinkFallback(content string) string {
	if !strings.Contains(content, "<") {
		return ""
	}
	doc, err := nethtml.Parse(strings.NewReader(content))
	if err != nil {
		return ""
	}
	var links strings.Builder
	seen := make(map[string]bool)
	var visit func(*nethtml.Node)
	visit = func(node *nethtml.Node) {
		if node.Type == nethtml.ElementNode {
			switch node.Data {
			case "template", "script", "style":
				return
			case "a":
				var href, rel string
				for _, attr := range node.Attr {
					switch attr.Key {
					case "href":
						href = strings.TrimSpace(attr.Val)
					case "rel":
						rel = attr.Val
					}
				}
				dest, err := url.Parse(href)
				if err != nil || (dest.Scheme != "https" && dest.Scheme != "http") || dest.Hostname() == "" || dest.User != nil || seen[href] {
					return
				}
				seen[href] = true
				links.WriteString(`<a href="` + html.EscapeString(href) + `"`)
				if rel != "" {
					links.WriteString(` rel="` + html.EscapeString(rel) + `"`)
				}
				links.WriteString(">" + html.EscapeString(dest.Hostname()) + "</a>\n")
				return
			}
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(doc)
	return links.String()
}
