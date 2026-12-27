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
          {
            "@type": "Dentist",
            "name": "Berlin Dental",
            "url": "https://berlin-dental.example",
            "telephone": "+49 30 123456",
            "address": { "@type": "PostalAddress", "streetAddress": "Teststrasse 1", "addressLocality": "Berlin", "postalCode": "10115" },
            "openingHours": "Mo-Fr 09:00-18:00",
            "sameAs": ["https://maps.google.com/?q=Berlin+Dental"]
          },
          { "@type": "FAQPage", "mainEntity": [{ "@type": "Question", "name": "Do you take new patients?", "acceptedAnswer": { "@type": "Answer", "text": "Yes, new patients can book a visit online." } }] }
        ]
      }
    </script>
  </head>
  <body></body>
</html>`;

    const signals = parsePageSignals(html, "https://berlin-dental.example");
    assert.equal(signals.hasLocalBusiness, true);
    assert.equal(signals.hasQualifyingSchema, true);
    assert.equal(signals.hasFaqPage, true);
    assert.equal(signals.schemaEntity?.type, "Dentist");
    assert.equal(signals.metaDescription, "Family dentist in Berlin");
    assert.equal(signals.openGraph.title, "Berlin Dental");
    assert.equal(signals.openGraph.image, "https://berlin-dental.example/og.jpg");
  });

  it("accepts complete Person JSON-LD as a schema alternative", () => {
    const html = `
      <script type="application/ld+json">
        {
          "@type": "Person",
          "name": "Ruslan Example",
          "jobTitle": "IT-Systemadministrator",
          "url": "https://ruslan.example",
          "email": "hello@ruslan.example",
          "sameAs": ["https://github.com/example"]
        }
      </script>`;
    const signals = parsePageSignals(html, "https://ruslan.example");
    assert.equal(signals.hasQualifyingSchema, true);
    assert.equal(signals.schemaEntity?.kind, "Person");
  });
});
