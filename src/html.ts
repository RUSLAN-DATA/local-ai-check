const LOCAL_BUSINESS_TYPES = new Set(
  [
    "LocalBusiness",
    "AnimalShelter",
    "ArchiveOrganization",
    "AutomotiveBusiness",
    "ChildCare",
    "Dentist",
    "DryCleaningOrLaundry",
    "EmergencyService",
    "EmploymentAgency",
    "EntertainmentBusiness",
    "FinancialService",
    "FoodEstablishment",
    "GovernmentOffice",
    "HealthAndBeautyBusiness",
    "HomeAndConstructionBusiness",
    "InternetCafe",
    "Library",
    "LodgingBusiness",
    "MedicalBusiness",
    "ProfessionalService",
    "RadioStation",
    "RealEstateAgent",
    "RecyclingCenter",
    "SelfStorage",
    "ShoppingCenter",
    "SportsActivityLocation",
    "Store",
    "TelevisionStation",
    "TouristInformationCenter",
    "TravelAgency",
    "Restaurant",
    "CafeOrCoffeeShop",
    "Bakery",
    "BarOrPub",
    "Hotel",
    "AutoRepair",
    "Electrician",
    "Plumber",
    "Attorney",
    "Notary",
    "AccountingService",
    "InsuranceAgency",
    "BeautySalon",
    "DaySpa",
    "HairSalon",
    "HealthClub",
    "ExerciseGym",
    "Physician",
    "Optician",
    "Pharmacy",
    "VeterinaryCare",
  ].map((value) => value.toLowerCase()),
);

export interface PageSignals {
  metaDescription: string | null;
  openGraph: {
    title: string | null;
    description: string | null;
    url: string | null;
    image: string | null;
    type: string | null;
  };
  jsonLdTypes: string[];
  hasLocalBusiness: boolean;
  hasFaqPage: boolean;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function attr(tag: string, name: string): string | null {
  const pattern = new RegExp(
    `${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(pattern);
  if (!match) {
    return null;
  }
  return decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
}

function collectMeta(html: string): Array<{ name: string; property: string; content: string }> {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  return tags.map((tag) => ({
    name: (attr(tag, "name") ?? "").toLowerCase(),
    property: (attr(tag, "property") ?? "").toLowerCase(),
    content: attr(tag, "content") ?? "",
  }));
}

function typesFromNode(node: unknown, into: Set<string>): void {
  if (!node || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      typesFromNode(item, into);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  const rawType = record["@type"];
  if (typeof rawType === "string") {
    into.add(rawType);
  } else if (Array.isArray(rawType)) {
    for (const item of rawType) {
      if (typeof item === "string") {
        into.add(item);
      }
    }
  }
  if (record["@graph"]) {
    typesFromNode(record["@graph"], into);
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === "object") {
      typesFromNode(value, into);
    }
  }
}

export function extractJsonLdTypes(html: string): string[] {
  const types = new Set<string>();
  const pattern =
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) {
      continue;
    }
    try {
      typesFromNode(JSON.parse(raw), types);
    } catch {
      // Ignore invalid JSON-LD blocks; the audit reports missing schema instead.
    }
  }
  return [...types];
}

export function parsePageSignals(html: string): PageSignals {
  const metas = collectMeta(html);
  const description =
    metas.find((meta) => meta.name === "description")?.content || null;
  const og = (property: string): string | null =>
    metas.find((meta) => meta.property === property)?.content || null;
  const jsonLdTypes = extractJsonLdTypes(html);
  const lowered = jsonLdTypes.map((type) => type.toLowerCase());

  return {
    metaDescription: description && description.length > 0 ? description : null,
    openGraph: {
      title: og("og:title"),
      description: og("og:description"),
      url: og("og:url"),
      image: og("og:image"),
      type: og("og:type"),
    },
    jsonLdTypes,
    hasLocalBusiness: lowered.some((type) => LOCAL_BUSINESS_TYPES.has(type)),
    hasFaqPage: lowered.includes("faqpage"),
  };
}

export function looksLikeSitemap(body: string, contentType: string): boolean {
  const trimmed = body.trim();
  if (!trimmed) {
    return false;
  }
  const xmlLike =
    contentType.includes("xml") ||
    trimmed.startsWith("<?xml") ||
    trimmed.includes("<urlset") ||
    trimmed.includes("<sitemapindex");
  return xmlLike && (trimmed.includes("<urlset") || trimmed.includes("<sitemapindex") || trimmed.includes("<url>"));
}

export function looksLikeLlmsTxt(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length < 20) {
    return false;
  }
  if (/<html[\s>]/i.test(trimmed)) {
    return false;
  }
  return true;
}
