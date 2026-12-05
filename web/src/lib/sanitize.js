// Journal/statblock HTML can contain player-authored content (biographies, journal pages), and
// the deck holds a GM-capable session — so it goes through DOMPurify, a maintained allowlist
// sanitizer, before rendering. The relay's Content-Security-Policy is a second line of defence.
import DOMPurify from "dompurify";
import { thumb } from "./thumb.js";

const purify = DOMPurify(window);

// Inline styles are kept for layout, but never anything script-like (legacy IE/Firefox vectors).
purify.addHook("uponSanitizeAttribute", (_node, data) => {
  if (data.attrName === "style" && /javascript:|vbscript:|expression\s*\(|behavior\s*:|-moz-binding/i.test(data.attrValue)) data.keepAttr = false;
});

purify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "IMG") {
    // Journal art is often multi-megabyte; cap it at reading width via the relay thumbnail cache.
    const src = node.getAttribute("src");
    if (src) node.setAttribute("src", thumb(src, 900));
    node.setAttribute("loading", "lazy");
    node.setAttribute("decoding", "async");
  }
  if (node.tagName === "A" && node.getAttribute("target")) node.setAttribute("rel", "noopener noreferrer");
});

export function sanitizeHtml(html) {
  return purify.sanitize(html ?? "", {
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "iframe", "frame", "object", "embed", "svg", "math"],
    FORBID_ATTR: ["srcset", "formaction"],
    ALLOW_DATA_ATTR: true, // Foundry inline rolls and content links use data-* attributes
  });
}
