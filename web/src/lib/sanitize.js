// Defense in depth: journal/statblock HTML can contain player-authored content, and the
// deck holds a GM-capable session. Strip anything executable before rendering.
import { thumb } from "./thumb.js";

const DROP = new Set(["SCRIPT", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "BASE", "FORM", "STYLE", "TEMPLATE", "NOSCRIPT"]);
const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "srcset", "poster"]);

export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html ?? ""}</body>`, "text/html");
  const walk = (node) => {
    for (const child of [...node.children]) {
      if (DROP.has(child.tagName)) { child.remove(); continue; }
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on")) child.removeAttribute(attr.name);
        else if (URL_ATTRS.has(name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value)) child.removeAttribute(attr.name);
        else if (name === "style" && /expression|url\s*\(\s*['"]?\s*javascript/i.test(attr.value)) child.removeAttribute(attr.name);
      }
      // Journal art is often multi-megabyte; cap it at reading width via the relay thumbnail cache.
      if (child.tagName === "IMG" && child.getAttribute("src")) child.setAttribute("src", thumb(child.getAttribute("src"), 900));
      if (child.tagName === "IMG") { child.setAttribute("loading", "lazy"); child.setAttribute("decoding", "async"); }
      walk(child);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
