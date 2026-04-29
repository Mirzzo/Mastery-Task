const REQUIRED_FIELDS = [
  ["documentType", "Document type is missing"],
  ["supplierName", "Supplier or company name is missing"],
  ["documentNumber", "Document number is missing"],
  ["issueDate", "Issue date is missing"],
  ["dueDate", "Due date is missing"],
  ["currency", "Currency is missing"],
];

export const SAMPLE_FILES = [
  { name: "invoice_1.pdf", path: "/invoice_1.pdf", kind: "PDF" },
  { name: "invoice_2.pdf", path: "/invoice_2.pdf", kind: "PDF" },
  { name: "invoice_3.pdf", path: "/invoice_3.pdf", kind: "PDF" },
  { name: "invoice_4.pdf", path: "/invoice_4.pdf", kind: "PDF" },
  { name: "invoice_5.pdf", path: "/invoice_5.pdf", kind: "PDF" },
  { name: "invoice_6.pdf", path: "/invoice_6.pdf", kind: "PDF" },
  { name: "po_1.pdf", path: "/po_1.pdf", kind: "PDF" },
  { name: "po_2.pdf", path: "/po_2.pdf", kind: "PDF" },
  { name: "data_1.csv", path: "/data_1.csv", kind: "CSV" },
  { name: "data_2.csv", path: "/data_2.csv", kind: "CSV" },
  { name: "data_3.csv", path: "/data_3.csv", kind: "CSV" },
  { name: "text_1.txt", path: "/text_1.txt", kind: "TXT" },
  { name: "text_2.txt", path: "/text_2.txt", kind: "TXT" },
  { name: "text_3.txt", path: "/text_3.txt", kind: "TXT" },
  { name: "img_1.png", path: "/img_1.png", kind: "Image" },
  { name: "img_2.png", path: "/img_2.png", kind: "Image" },
  { name: "img_3.png", path: "/img_3.png", kind: "Image" },
  { name: "img_4.png", path: "/img_4.png", kind: "Image" },
  { name: "img_5.png", path: "/img_5.png", kind: "Image" },
  { name: "img_6.png", path: "/img_6.png", kind: "Image" },
];

const IMAGE_SAMPLE_TEXT = {
  "img_1.png": "Invoice 3724\nSupplier Img 0\nTotal: 1123 BAM",
  "img_2.png": "Invoice 3293\nSupplier Img 1\nTotal: 514 USD",
  "img_3.png": "Invoice 3490\nSupplier Img 2\nTotal: 1634 BAM",
  "img_4.png": "Invoice 3561\nSupplier Img 3\nTotal: 502 BAM",
  "img_5.png": "Invoice 3872\nSupplier Img 4\nTotal: 1062 EUR",
  "img_6.png": "Invoice 3205\nSupplier Img 5\nTotal: 439 EUR",
};

export function createEmptyDocument(sourceName = "manual-entry") {
  return finalizeDocument({
    id: crypto.randomUUID(),
    sourceName,
    sourceType: inferFileKind(sourceName),
    importedAt: new Date().toISOString(),
    status: "Uploaded",
    previewUrl: "",
    rawText: "",
    extractionNotes: ["Manual entry started without an attached source file."],
    data: emptyData(),
  });
}

export async function processSampleDataset() {
  const documents = [];

  for (const file of SAMPLE_FILES) {
    if (file.kind === "Image") {
      documents.push(parseImageSample(file));
      continue;
    }

    const response = await fetch(file.path);
    if (!response.ok) {
      throw new Error(`Could not load ${file.name}`);
    }

    if (file.kind === "PDF") {
      documents.push(await parsePdfBuffer(await response.arrayBuffer(), file.name, file.path));
    } else {
      documents.push(parseTextLikeDocument(await response.text(), file.name));
    }
  }

  return validateDocuments(documents);
}

export async function processUploadedFile(file) {
  const kind = inferFileKind(file.name, file.type);
  const previewUrl = file.type.startsWith("image/") || file.type === "application/pdf"
    ? URL.createObjectURL(file)
    : "";

  if (kind === "CSV" || kind === "TXT") {
    const document = parseTextLikeDocument(await file.text(), file.name);
    return finalizeDocument({ ...document, previewUrl });
  }

  if (kind === "PDF") {
    const document = await parsePdfBuffer(await file.arrayBuffer(), file.name, previewUrl);
    return finalizeDocument({ ...document, previewUrl });
  }

  return finalizeDocument({
    id: crypto.randomUUID(),
    sourceName: file.name,
    sourceType: kind,
    importedAt: new Date().toISOString(),
    status: "Uploaded",
    previewUrl,
    rawText: "",
    extractionNotes: [
      "Image OCR is queued for a production OCR service. Reviewers can enter fields manually now.",
    ],
    data: {
      ...emptyData(),
      documentType: file.name.toLowerCase().includes("po") ? "purchase_order" : "invoice",
      documentNumber: documentNumberFromFilename(file.name),
    },
  });
}

export function validateDocuments(documents) {
  const counts = documents.reduce((acc, document) => {
    const number = normalizeText(document.data.documentNumber);
    if (number) acc.set(number, (acc.get(number) || 0) + 1);
    return acc;
  }, new Map());

  return documents.map((document) => {
    const issues = validateDocument(document, counts);
    const status = document.status === "Rejected"
      ? "Rejected"
      : issues.some((issue) => issue.severity === "error")
        ? "Needs Review"
        : document.status === "Validated"
          ? "Validated"
          : "Needs Review";

    return { ...document, status, issues };
  });
}

export function applyDocumentUpdate(documents, documentId, updater) {
  const updated = documents.map((document) => (
    document.id === documentId ? updater(structuredClone(document)) : document
  ));

  return validateDocuments(updated);
}

export function setDocumentStatus(documents, documentId, status) {
  const updated = documents.map((document) => (
    document.id === documentId ? { ...document, status } : document
  ));

  if (status === "Rejected") {
    return updated;
  }

  return validateDocuments(updated);
}

export function formatMoney(value, currency = "") {
  if (value === "" || value === null || Number.isNaN(Number(value))) return "-";
  const suffix = currency ? ` ${currency}` : "";
  return `${Number(value).toLocaleString(undefined, {
    minimumFractionDigits: Number(value) % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}${suffix}`;
}

export function recalculateAmounts(data) {
  const subtotal = roundMoney(data.lineItems.reduce((sum, item) => sum + numeric(item.total), 0));
  const tax = data.taxRate === "" ? numeric(data.tax) : roundMoney(subtotal * numeric(data.taxRate) / 100);

  return {
    ...data,
    subtotal,
    tax,
    total: roundMoney(subtotal + tax),
  };
}

function parseImageSample(file) {
  const rawText = IMAGE_SAMPLE_TEXT[file.name] || "";

  return finalizeDocument({
    id: crypto.randomUUID(),
    sourceName: file.name,
    sourceType: "Image",
    importedAt: new Date().toISOString(),
    status: "Uploaded",
    previewUrl: file.path,
    rawText,
    extractionNotes: [
      "Loaded from bundled image sample text. Production OCR would replace this fixture extractor.",
    ],
    data: parseLooseText(rawText, file.name),
  });
}

function parseTextLikeDocument(text, sourceName) {
  const kind = inferFileKind(sourceName);
  const data = kind === "CSV" ? parseCsv(text, sourceName) : parseLooseText(text, sourceName);

  return finalizeDocument({
    id: crypto.randomUUID(),
    sourceName,
    sourceType: kind,
    importedAt: new Date().toISOString(),
    status: "Uploaded",
    previewUrl: "",
    rawText: text,
    extractionNotes: [`Parsed ${kind} content with deterministic field extraction.`],
    data,
  });
}

async function parsePdfBuffer(buffer, sourceName, previewUrl = "") {
  const pdfText = binaryToString(new Uint8Array(buffer));
  const streamMatch = pdfText.match(/stream\r?\n([\s\S]*?)endstream/);

  if (!streamMatch) {
    return pdfFallbackDocument(sourceName, previewUrl, "No extractable PDF stream was found.");
  }

  try {
    const decoded = ascii85Decode(streamMatch[1].trim());
    const inflated = await inflateDeflate(decoded);
    const contentStream = binaryToString(new Uint8Array(inflated));
    const tokens = extractPdfTextTokens(contentStream);

    return finalizeDocument({
      id: crypto.randomUUID(),
      sourceName,
      sourceType: "PDF",
      importedAt: new Date().toISOString(),
      status: "Uploaded",
      previewUrl,
      rawText: tokens.join("\n"),
      extractionNotes: [
        "Decoded ReportLab PDF text stream with ASCII85 and Flate filters.",
      ],
      data: parsePdfTokens(tokens, sourceName),
    });
  } catch (error) {
    return pdfFallbackDocument(sourceName, previewUrl, `PDF extraction failed: ${error.message}`);
  }
}

function pdfFallbackDocument(sourceName, previewUrl, note) {
  return finalizeDocument({
    id: crypto.randomUUID(),
    sourceName,
    sourceType: "PDF",
    importedAt: new Date().toISOString(),
    status: "Uploaded",
    previewUrl,
    rawText: "",
    extractionNotes: [note],
    data: {
      ...emptyData(),
      documentType: sourceName.toLowerCase().startsWith("po") ? "purchase_order" : "invoice",
      documentNumber: documentNumberFromFilename(sourceName),
    },
  });
}

function parseCsv(text, sourceName) {
  const rows = parseCsvRows(text);
  const [header, ...body] = rows;
  const fields = header.map((value) => normalizeText(value));
  const idx = (field) => fields.indexOf(field);

  const lineItems = body
    .filter((row) => row.some(Boolean))
    .map((row, index) => {
      const quantity = numeric(row[idx("qty")]);
      const unitPrice = numeric(row[idx("price")]);
      const total = numeric(row[idx("total")]);

      return {
        id: crypto.randomUUID(),
        description: row[idx("desc")] || `Item ${index + 1}`,
        quantity,
        unitPrice,
        total,
      };
    });

  const subtotal = roundMoney(lineItems.reduce((sum, item) => sum + numeric(item.total), 0));

  return {
    ...emptyData(),
    documentType: "invoice",
    supplierName: sourceName.replace(/\.[^.]+$/, "").replace(/_/g, " ").toUpperCase(),
    documentNumber: documentNumberFromFilename(sourceName),
    lineItems,
    subtotal,
    tax: 0,
    total: subtotal,
  };
}

function parseLooseText(text, sourceName) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const joined = lines.join("\n");
  const firstLine = lines[0] || "";
  const totalMatch = joined.match(/Total\s*:?\s*([\d.,]+)\s*([A-Z]{3})?/i);
  const invoiceMatch = joined.match(/Invoice\s+([A-Z-]*\d+)/i);
  const poMatch = joined.match(/Purchase\s*Order\s+([A-Z-]*\d+)/i);
  const supplierMatch = joined.match(/Supplier\s*:?\s*([^\n]+)/i);
  const total = totalMatch ? numeric(totalMatch[1]) : 0;

  return {
    ...emptyData(),
    documentType: /purchase order|^po\b/i.test(firstLine) ? "purchase_order" : "invoice",
    supplierName: supplierMatch ? supplierMatch[1].trim() : "",
    documentNumber: invoiceMatch?.[1] || poMatch?.[1] || documentNumberFromFilename(sourceName),
    currency: totalMatch?.[2] || "",
    lineItems: total
      ? [{
          id: crypto.randomUUID(),
          description: "Unstructured total",
          quantity: 1,
          unitPrice: total,
          total,
        }]
      : [],
    subtotal: total,
    tax: 0,
    total,
  };
}

function parsePdfTokens(tokens, sourceName) {
  const documentType = tokens[0]?.toLowerCase().includes("purchase")
    ? "purchase_order"
    : "invoice";
  const supplierName = tokenAfter(tokens, "Supplier:");
  const documentNumber = tokenAfter(tokens, "Number:") || documentNumberFromFilename(sourceName);
  const issueDate = tokenAfter(tokens, "Date:");
  const headerIndex = findHeaderIndex(tokens);
  const lineItems = [];

  if (headerIndex >= 0) {
    const itemStart = headerIndex + 4;
    const description = tokens[itemStart];
    const quantity = numeric(tokens[itemStart + 1]);
    const unitPrice = numeric(tokens[itemStart + 2]);
    const total = numeric(tokens[itemStart + 3]);

    if (description && !Number.isNaN(quantity)) {
      lineItems.push({
        id: crypto.randomUUID(),
        description,
        quantity,
        unitPrice,
        total,
      });
    }
  }

  const subtotal = numeric(tokenAfter(tokens, "Subtotal"));
  const taxLabel = tokens.find((token) => /^Tax/i.test(token)) || "";
  const taxRate = Number(taxLabel.match(/\((\d+(?:\.\d+)?)%\)/)?.[1] || 0);
  const tax = numeric(tokenAfter(tokens, taxLabel));
  const total = numeric(tokenAfterLast(tokens, "Total"));

  return {
    ...emptyData(),
    documentType,
    supplierName,
    documentNumber,
    issueDate,
    lineItems,
    subtotal,
    tax,
    taxRate,
    total,
  };
}

function validateDocument(document, documentNumberCounts) {
  const data = document.data;
  const issues = [];

  for (const [field, message] of REQUIRED_FIELDS) {
    if (!normalizeText(data[field])) {
      issues.push({ severity: "error", field, message });
    }
  }

  if (!data.lineItems.length) {
    issues.push({
      severity: "error",
      field: "lineItems",
      message: "At least one line item is required",
    });
  }

  if (data.issueDate && Number.isNaN(Date.parse(data.issueDate))) {
    issues.push({ severity: "error", field: "issueDate", message: "Issue date is invalid" });
  }

  if (data.dueDate && Number.isNaN(Date.parse(data.dueDate))) {
    issues.push({ severity: "error", field: "dueDate", message: "Due date is invalid" });
  }

  if (data.issueDate && data.dueDate && Date.parse(data.dueDate) < Date.parse(data.issueDate)) {
    issues.push({
      severity: "error",
      field: "dueDate",
      message: "Due date cannot be before issue date",
    });
  }

  const number = normalizeText(data.documentNumber);
  if (number && documentNumberCounts.get(number) > 1) {
    issues.push({
      severity: "error",
      field: "documentNumber",
      message: `Duplicate document number "${data.documentNumber}"`,
    });
  }

  data.lineItems.forEach((item, index) => {
    const expected = roundMoney(numeric(item.quantity) * numeric(item.unitPrice));
    if (!moneyEqual(expected, numeric(item.total))) {
      issues.push({
        severity: "error",
        field: "lineItems",
        message: `Line ${index + 1} total should be ${expected}`,
      });
    }
  });

  const lineSubtotal = roundMoney(data.lineItems.reduce((sum, item) => sum + numeric(item.total), 0));
  if (data.lineItems.length && !moneyEqual(lineSubtotal, numeric(data.subtotal))) {
    issues.push({
      severity: "error",
      field: "subtotal",
      message: `Subtotal should equal line items total (${lineSubtotal})`,
    });
  }

  const expectedTotal = roundMoney(numeric(data.subtotal) + numeric(data.tax));
  if (!moneyEqual(expectedTotal, numeric(data.total))) {
    issues.push({
      severity: "error",
      field: "total",
      message: `Total should equal subtotal plus tax (${expectedTotal})`,
    });
  }

  if (data.taxRate !== "" && !moneyEqual(roundMoney(numeric(data.subtotal) * numeric(data.taxRate) / 100), numeric(data.tax))) {
    issues.push({
      severity: "error",
      field: "tax",
      message: `Tax should be ${roundMoney(numeric(data.subtotal) * numeric(data.taxRate) / 100)} for ${data.taxRate}%`,
    });
  }

  if (document.sourceType === "Image" && !document.rawText) {
    issues.push({
      severity: "warning",
      field: "rawText",
      message: "Image needs OCR or manual review before final approval",
    });
  }

  return issues;
}

function finalizeDocument(document) {
  return {
    ...document,
    data: {
      ...emptyData(),
      ...document.data,
      lineItems: document.data.lineItems || [],
    },
    issues: document.issues || [],
  };
}

function emptyData() {
  return {
    documentType: "",
    supplierName: "",
    documentNumber: "",
    issueDate: "",
    dueDate: "",
    currency: "",
    lineItems: [],
    subtotal: 0,
    tax: 0,
    taxRate: "",
    total: 0,
  };
}

function inferFileKind(name, mimeType = "") {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return "PDF";
  if (lower.endsWith(".csv") || mimeType.includes("csv")) return "CSV";
  if (lower.endsWith(".txt") || mimeType.startsWith("text/")) return "TXT";
  if (mimeType.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(lower)) return "Image";
  return "Unknown";
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (char === "\"" && next === "\"") {
      cell += "\"";
      i += 1;
    } else if (char === "\"") {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((currentRow) => currentRow.some(Boolean));
}

function extractPdfTextTokens(contentStream) {
  return [...contentStream.matchAll(/\((?:\\.|[^\\)])*\)\s*Tj/g)]
    .map(([literal]) => decodePdfLiteral(literal.replace(/\s*Tj$/, "")))
    .map((value) => value.trim())
    .filter(Boolean);
}

function decodePdfLiteral(literal) {
  const body = literal.slice(1, -1);
  return body
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t");
}

function ascii85Decode(input) {
  const bytes = [];
  let group = [];

  for (const char of input.replace(/\s/g, "")) {
    if (char === "~") break;
    if (char === "z" && group.length === 0) {
      bytes.push(0, 0, 0, 0);
      continue;
    }

    group.push(char.charCodeAt(0) - 33);

    if (group.length === 5) {
      let value = 0;
      for (const digit of group) value = value * 85 + digit;
      bytes.push((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
      group = [];
    }
  }

  if (group.length) {
    const originalLength = group.length;
    while (group.length < 5) group.push(84);
    let value = 0;
    for (const digit of group) value = value * 85 + digit;
    const tail = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
    bytes.push(...tail.slice(0, originalLength - 1));
  }

  return new Uint8Array(bytes);
}

async function inflateDeflate(bytes) {
  if (!("DecompressionStream" in globalThis)) {
    throw new Error("This browser does not expose DecompressionStream for FlateDecode PDFs");
  }

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Response(stream).arrayBuffer();
}

function binaryToString(bytes) {
  const chunks = [];
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }

  return chunks.join("");
}

function tokenAfter(tokens, label) {
  const index = tokens.findIndex((token) => normalizeText(token) === normalizeText(label));
  return index >= 0 ? (tokens[index + 1] || "").trim() : "";
}

function tokenAfterLast(tokens, label) {
  let found = "";
  tokens.forEach((token, index) => {
    if (normalizeText(token) === normalizeText(label)) found = tokens[index + 1] || "";
  });
  return found.trim();
}

function findHeaderIndex(tokens) {
  for (let index = 0; index < tokens.length - 3; index += 1) {
    if (
      normalizeText(tokens[index]) === "description"
      && normalizeText(tokens[index + 1]) === "qty"
      && normalizeText(tokens[index + 2]) === "unit price"
      && normalizeText(tokens[index + 3]) === "total"
    ) {
      return index;
    }
  }

  return -1;
}

function documentNumberFromFilename(sourceName) {
  const base = sourceName.replace(/\.[^.]+$/, "");
  return base.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toUpperCase();
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function numeric(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function moneyEqual(a, b) {
  return Math.abs(numeric(a) - numeric(b)) < 0.01;
}
