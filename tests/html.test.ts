import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePageSignals } from "../src/html.js";

describe("parsePageSignals", () => {
  it("extracts LocalBusiness, FAQPage, meta description, and Open Graph tags", () => {
    const html = `
<!doctype html>
<html>
  <head>
    <meta name="description" content="Family dentist in Berlin">
    <meta property="og:title" content="Berlin Dental">
    <meta property="og:description" content="Family dentist in Berlin">
    <meta property="og:url" content="https://berlin-dental.example">
    <meta property="og:image" content="https://berlin-dental.example/og.jpg">
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Dentist", "name": "Berlin Dental" },
          { "@type": "FAQPage", "mainEntity": [] }
        ]
      }
    </script>
  </head>
  <body></body>
</html>`;

    const signals = parsePageSignals(html);
    assert.equal(signals.hasLocalBusiness, true);
    assert.equal(signals.hasFaqPage, true);
    assert.equal(signals.metaDescription, "Family dentist in Berlin");
    assert.equal(signals.openGraph.title, "Berlin Dental");
    assert.equal(signals.openGraph.image, "https://berlin-dental.example/og.jpg");
  });
});
