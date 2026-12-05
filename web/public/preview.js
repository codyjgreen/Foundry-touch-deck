/* ?only=phone|portrait|landscape */
const only = new URLSearchParams(location.search).get("only");
if (only) document.querySelectorAll("[data-d]").forEach((d) => d.dataset.d !== only && d.remove());
