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

export interface SchemaEntity {
  kind: "LocalBusiness" | "Person";
  type: string;
  name: string;
  url: string;
  telephone: string;
  email: string;
  jobTitle: string;
  hasAddress: boolean;
}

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
  hasQualifyingSchema: boolean;
  hasFaqPage: boolean;
  schemaEntity: SchemaEntity | null;
  schemaWarnings: string[];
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

function asString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (value && typeof value === "object" && "name" in value) {
    return asString((value as { name?: unknown }).name);
  }
  return "";
}

function typeList(record: Record<string, unknown>): string[] {
  const rawType = record["@type"];
  if (typeof rawType === "string") {
    return [rawType];
  }
  if (Array.isArray(rawType)) {
    return rawType.filter((item): item is string => typeof item === "string");
  }
  return [];
}

function hasAddress(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return ["streetAddress", "addressLocality", "postalCode", "addressCountry"].some(
    (key) => asString(record[key]).length > 0,
  );
}

function collectNodes(node: unknown, into: Record<string, unknown>[]): void {
  if (!node || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectNodes(item, into);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  into.push(record);
  if (record["@graph"]) {
    collectNodes(record["@graph"], into);
  }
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
  for (const type of typeList(record)) {
    into.add(type);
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

export function extractJsonLdDocuments(html: string): unknown[] {
  const documents: unknown[] = [];
  const pattern =
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) {
      continue;
    }
    try {
      documents.push(JSON.parse(raw));
    } catch {
      // Ignore invalid JSON-LD blocks; the audit reports missing schema instead.
    }
  }
  return documents;
}

export function extractJsonLdTypes(html: string): string[] {
  const types = new Set<string>();
  for (const document of extractJsonLdDocuments(html)) {
    typesFromNode(document, types);
  }
  return [...types];
}

function toLocalBusiness(record: Record<string, unknown>): SchemaEntity | null {
  const types = typeList(record);
  const matched = types.find((type) => LOCAL_BUSINESS_TYPES.has(type.toLowerCase()));
  if (!matched) {
    return null;
  }
  return {
    kind: "LocalBusiness",
    type: matched,
    name: asString(record.name),
    url: asString(record.url),
    telephone: asString(record.telephone),
    email: asString(record.email),
    jobTitle: "",
    hasAddress: hasAddress(record.address),
  };
}

function toPerson(record: Record<string, unknown>): SchemaEntity | null {
  const types = typeList(record);
  if (!types.some((type) => type.toLowerCase() === "person")) {
    return null;
  }
  return {
    kind: "Person",
    type: "Person",
    name: asString(record.name),
    url: asString(record.url),
    telephone: asString(record.telephone),
    email: asString(record.email),
    jobTitle: asString(record.jobTitle),
    hasAddress: hasAddress(record.address),
  };
}

function isCompleteLocalBusiness(entity: SchemaEntity): boolean {
  return Boolean(entity.name && entity.hasAddress && entity.telephone && entity.url);
}

function isCompletePerson(entity: SchemaEntity): boolean {
  return Boolean(
    entity.name && entity.jobTitle && entity.url && (entity.email || entity.telephone),
  );
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function looksLikePhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 6;
}

export function schemaQualityWarnings(
  entity: SchemaEntity,
  pageUrl: string,
): string[] {
  const warnings: string[] = [];
  if (!entity.name) {
    warnings.push(`${entity.type} name is empty.`);
  }
  if (entity.telephone && !looksLikePhone(entity.telephone)) {
    warnings.push(`${entity.type} telephone does not look like a phone number.`);
  }
  if (entity.url) {
    const pageHost = hostnameOf(pageUrl);
    const schemaHost = hostnameOf(entity.url);
    if (pageHost && schemaHost && pageHost !== schemaHost) {
      warnings.push(
        `${entity.type} url host ${schemaHost} does not match audited domain ${pageHost}.`,
      );
    }
  }
  return warnings;
}

export function findSchemaEntity(html: string): SchemaEntity | null {
  const nodes: Record<string, unknown>[] = [];
  for (const document of extractJsonLdDocuments(html)) {
    collectNodes(document, nodes);
  }

  const localBusinesses = nodes
    .map(toLocalBusiness)
    .filter((entity): entity is SchemaEntity => entity !== null);
  const completeBusiness = localBusinesses.find(isCompleteLocalBusiness);
  if (completeBusiness) {
    return completeBusiness;
  }

  const people = nodes
    .map(toPerson)
    .filter((entity): entity is SchemaEntity => entity !== null);
  const completePerson = people.find(isCompletePerson);
  if (completePerson) {
    return completePerson;
  }

  return localBusinesses[0] ?? people[0] ?? null;
}

export function parsePageSignals(html: string, pageUrl = ""): PageSignals {
  const metas = collectMeta(html);
  const description =
    metas.find((meta) => meta.name === "description")?.content || null;
  const og = (property: string): string | null =>
    metas.find((meta) => meta.property === property)?.content || null;
  const jsonLdTypes = extractJsonLdTypes(html);
  const lowered = jsonLdTypes.map((type) => type.toLowerCase());
  const schemaEntity = findSchemaEntity(html);
  const complete =
    schemaEntity &&
    ((schemaEntity.kind === "LocalBusiness" && isCompleteLocalBusiness(schemaEntity)) ||
      (schemaEntity.kind === "Person" && isCompletePerson(schemaEntity)));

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
    hasLocalBusiness: Boolean(complete && schemaEntity?.kind === "LocalBusiness"),
    hasQualifyingSchema: Boolean(complete),
    hasFaqPage: lowered.includes("faqpage"),
    schemaEntity,
    schemaWarnings: schemaEntity ? schemaQualityWarnings(schemaEntity, pageUrl) : [],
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

export { isCompleteLocalBusiness, isCompletePerson };
