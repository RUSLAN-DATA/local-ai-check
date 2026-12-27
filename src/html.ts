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
  streetAddress: string;
  addressLocality: string;
  postalCode: string;
  hasOpeningHours: boolean;
  sameAs: string[];
}

export type SchemaWarningCode =
  | "empty-name"
  | "phone"
  | "url-mismatch"
  | "address"
  | "hours"
  | "name-mismatch"
  | "same-as"
  | "person-job-title"
  | "person-profiles";

export interface SchemaWarning {
  code: SchemaWarningCode;
  detail: string;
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
  faqQuestionCount: number;
  invalidJsonLdCount: number;
  schemaEntity: SchemaEntity | null;
  schemaWarnings: SchemaWarning[];
  pageName: string;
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

function addressField(value: unknown, key: string): string {
  if (!value || typeof value !== "object") {
    return "";
  }
  return asString((value as Record<string, unknown>)[key]);
}

function sameAsList(value: unknown): string[] {
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  return [];
}

function hasOpeningHours(record: Record<string, unknown>): boolean {
  return Boolean(record.openingHours || record.openingHoursSpecification);
}

function pageNameFromHtml(html: string): string {
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const og = html.match(/<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*>/i)?.[0] ?? "";
  return decodeHtml(attr(og, "content") || title.replace(/<[^>]+>/g, ""));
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
  return extractJsonLdParse(html).documents;
}

export function extractJsonLdParse(html: string): { documents: unknown[]; invalidCount: number } {
  const documents: unknown[] = [];
  let invalidCount = 0;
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
      invalidCount += 1;
    }
  }
  return { documents, invalidCount };
}

function collectFaqQuestions(node: unknown, into: Array<{ question: string; answer: string }>): void {
  if (!node || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectFaqQuestions(item, into);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  const types = typeList(record).map((type) => type.toLowerCase());
  if (types.includes("faqpage")) {
    const entities = Array.isArray(record.mainEntity)
      ? record.mainEntity
      : record.mainEntity
        ? [record.mainEntity]
        : [];
    for (const entity of entities) {
      if (!entity || typeof entity !== "object") {
        continue;
      }
      const question = entity as Record<string, unknown>;
      const answerNode = question.acceptedAnswer;
      const answer =
        typeof answerNode === "string"
          ? answerNode
          : answerNode && typeof answerNode === "object"
            ? asString((answerNode as Record<string, unknown>).text)
            : "";
      into.push({ question: asString(question.name), answer });
    }
  }
  if (record["@graph"]) {
    collectFaqQuestions(record["@graph"], into);
  }
}

export function countValidFaqQuestions(html: string): number {
  const questions: Array<{ question: string; answer: string }> = [];
  for (const document of extractJsonLdDocuments(html)) {
    collectFaqQuestions(document, questions);
  }
  return questions.filter((item) => item.question.length >= 8 && item.answer.length >= 12).length;
}

function looksLikeHttpUrl(value: string | null): boolean {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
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
    streetAddress:
      typeof record.address === "string"
        ? record.address.trim()
        : addressField(record.address, "streetAddress"),
    addressLocality: addressField(record.address, "addressLocality"),
    postalCode: addressField(record.address, "postalCode"),
    hasOpeningHours: hasOpeningHours(record),
    sameAs: sameAsList(record.sameAs),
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
    streetAddress:
      typeof record.address === "string"
        ? record.address.trim()
        : addressField(record.address, "streetAddress"),
    addressLocality: addressField(record.address, "addressLocality"),
    postalCode: addressField(record.address, "postalCode"),
    hasOpeningHours: hasOpeningHours(record),
    sameAs: sameAsList(record.sameAs),
  };
}

function isCompleteLocalBusiness(entity: SchemaEntity): boolean {
  const addressOk = Boolean(
    entity.hasAddress && entity.addressLocality && (entity.postalCode || entity.streetAddress),
  );
  return Boolean(entity.name && addressOk && entity.telephone && entity.url);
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

function namesLooselyMatch(schemaName: string, pageName: string): boolean {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9а-яёäöüß]+/gi, " ").trim();
  const left = normalize(schemaName);
  const right = normalize(pageName);
  if (!left || !right) {
    return true;
  }
  return left.includes(right) || right.includes(left);
}

function hasProfileLink(sameAs: string[], needles: string[]): boolean {
  return sameAs.some((url) => needles.some((needle) => url.toLowerCase().includes(needle)));
}

export function schemaQualityWarnings(
  entity: SchemaEntity,
  pageUrl: string,
  pageName = "",
): SchemaWarning[] {
  const warnings: SchemaWarning[] = [];
  if (!entity.name) {
    warnings.push({ code: "empty-name", detail: `${entity.type} name is empty.` });
  }
  if (entity.telephone && !looksLikePhone(entity.telephone)) {
    warnings.push({
      code: "phone",
      detail: `${entity.type} telephone does not look like a phone number.`,
    });
  }
  if (entity.url) {
    const pageHost = hostnameOf(pageUrl);
    const schemaHost = hostnameOf(entity.url);
    if (pageHost && schemaHost && pageHost !== schemaHost) {
      warnings.push({
        code: "url-mismatch",
        detail: `${entity.type} url host ${schemaHost} does not match audited domain ${pageHost}.`,
      });
    }
  }
  if (entity.kind === "LocalBusiness" && (!entity.addressLocality || !entity.postalCode)) {
    warnings.push({
      code: "address",
      detail: `${entity.type} address is missing a city or postal code.`,
    });
  }
  if (entity.kind === "LocalBusiness" && !entity.hasOpeningHours) {
    warnings.push({
      code: "hours",
      detail: `${entity.type} opening hours are missing.`,
    });
  }
  if (entity.name && pageName && !namesLooselyMatch(entity.name, pageName)) {
    warnings.push({
      code: "name-mismatch",
      detail: `${entity.type} name does not match the name on the page.`,
    });
  }
  if (
    entity.kind === "LocalBusiness" &&
    !hasProfileLink(entity.sameAs, ["google.", "maps.google", "facebook.", "instagram.", "linkedin."])
  ) {
    warnings.push({
      code: "same-as",
      detail: `${entity.type} has no sameAs links to Google Maps or social profiles.`,
    });
  }
  if (entity.kind === "Person" && !entity.jobTitle) {
    warnings.push({ code: "person-job-title", detail: "Person jobTitle is missing." });
  }
  if (
    entity.kind === "Person" &&
    !hasProfileLink(entity.sameAs, ["linkedin.", "github."])
  ) {
    warnings.push({
      code: "person-profiles",
      detail: "Person has no LinkedIn or GitHub profile links.",
    });
  }
  return warnings;
}

export function formatSchemaWarnings(warnings: SchemaWarning[]): string {
  return warnings.map((warning) => warning.detail).join(" ");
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
  const parsedLd = extractJsonLdParse(html);
  const jsonLdTypes = extractJsonLdTypes(html);
  const schemaEntity = findSchemaEntity(html);
  const faqQuestionCount = countValidFaqQuestions(html);
  const complete =
    schemaEntity &&
    ((schemaEntity.kind === "LocalBusiness" && isCompleteLocalBusiness(schemaEntity)) ||
      (schemaEntity.kind === "Person" && isCompletePerson(schemaEntity)));
  const pageName = pageNameFromHtml(html);

  return {
    metaDescription: description && description.length > 0 ? description : null,
    openGraph: {
      title: og("og:title"),
      description: og("og:description"),
      url: looksLikeHttpUrl(og("og:url")) ? og("og:url") : null,
      image: looksLikeHttpUrl(og("og:image")) ? og("og:image") : null,
      type: og("og:type"),
    },
    jsonLdTypes,
    hasLocalBusiness: Boolean(complete && schemaEntity?.kind === "LocalBusiness"),
    hasQualifyingSchema: Boolean(complete),
    hasFaqPage: faqQuestionCount > 0,
    faqQuestionCount,
    invalidJsonLdCount: parsedLd.invalidCount,
    schemaEntity,
    schemaWarnings: schemaEntity ? schemaQualityWarnings(schemaEntity, pageUrl, pageName) : [],
    pageName,
  };
}

export function extractSitemapLocs(body: string): string[] {
  const locs = [...body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((match) => match[1].trim());
  return locs.filter((loc) => {
    try {
      const parsed = new URL(loc);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  });
}

export function looksLikeSitemap(body: string, contentType: string): boolean {
  const trimmed = body.trim();
  if (!trimmed || /<html[\s>]/i.test(trimmed)) {
    return false;
  }
  const xmlLike =
    contentType.includes("xml") ||
    trimmed.startsWith("<?xml") ||
    trimmed.includes("<urlset") ||
    trimmed.includes("<sitemapindex");
  if (!xmlLike) {
    return false;
  }
  const hasRoot = /<urlset[\s>]/i.test(trimmed) || /<sitemapindex[\s>]/i.test(trimmed);
  const closed =
    /<\/urlset>/i.test(trimmed) || /<\/sitemapindex>/i.test(trimmed);
  return hasRoot && closed && extractSitemapLocs(trimmed).length > 0;
}

export function looksLikeLlmsTxt(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length < 40) {
    return false;
  }
  if (/<html[\s>]/i.test(trimmed)) {
    return false;
  }
  const hasHeading = /^#\s+\S+/m.test(trimmed);
  const hasLink = /\[[^\]]+\]\(https?:\/\/[^)]+\)/i.test(trimmed) || /https?:\/\/\S+/i.test(trimmed);
  const hasSubstance = trimmed.split(/\n/).filter((line) => line.trim().length > 0).length >= 3;
  return hasHeading && hasLink && hasSubstance;
}

export { isCompleteLocalBusiness, isCompletePerson };
