package router

import (
	"html"
	"net/url"
	"strings"

	nethtml "golang.org/x/net/html"
)

// The initial homepage includes configured LMSpeed links in its visible footer.
// Other external links remain available to readers without JavaScript.
func initialHomeLinks(content string) string {
	if !strings.Contains(content, "<") {
		return ""
	}
	doc, err := nethtml.Parse(strings.NewReader(content))
	if err != nil {
		return ""
	}
	var links, lmspeed strings.Builder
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
				target, label := &links, dest.Hostname()
				if strings.EqualFold(dest.Hostname(), "lmspeed.net") || strings.EqualFold(dest.Hostname(), "www.lmspeed.net") {
					target, label = &lmspeed, "LMSpeed"
				}
				target.WriteString(`<a href="` + html.EscapeString(href) + `"`)
				if rel != "" {
					target.WriteString(` rel="` + html.EscapeString(rel) + `"`)
				}
				target.WriteString(">" + html.EscapeString(label) + "</a>\n")
				return
			}
		}
		for child := node.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(doc)
	var footer string
	if lmspeed.Len() > 0 {
		footer = `<footer id="initial-home-links" class="home-partner-links">` + lmspeed.String() + `</footer>`
	}
	if links.Len() > 0 {
		footer += `<noscript>` + links.String() + `</noscript>`
	}
	return footer
}
