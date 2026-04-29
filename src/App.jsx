import { useEffect, useMemo, useState } from "react";
import {
  applyDocumentUpdate,
  createEmptyDocument,
  formatMoney,
  processSampleDataset,
  processUploadedFile,
  recalculateAmounts,
  setDocumentStatus,
  validateDocuments,
} from "./documentEngine.js";

const STORAGE_KEY = "mastery-smart-documents";

function App() {
  const [documents, setDocuments] = useState(() => loadStoredDocuments());
  const [selectedId, setSelectedId] = useState("");
  const [notice, setNotice] = useState("Load the provided dataset or upload documents to begin.");
  const [isProcessing, setIsProcessing] = useState(false);

  const selectedDocument = useMemo(() => (
    documents.find((document) => document.id === selectedId) || documents[0] || null
  ), [documents, selectedId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(documents.map(serializeDocument)));
  }, [documents]);

  useEffect(() => {
    if (!selectedId && documents[0]) setSelectedId(documents[0].id);
  }, [documents, selectedId]);

  const metrics = useMemo(() => buildMetrics(documents), [documents]);

  async function handleLoadSamples() {
    setIsProcessing(true);
    setNotice("Processing bundled PDFs, CSVs, TXT files, and image samples...");
    try {
      const processed = await processSampleDataset();
      setDocuments(processed);
      setSelectedId(processed[0]?.id || "");
      setNotice(`Processed ${processed.length} bundled documents.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleFiles(event) {
    const files = [...event.target.files];
    if (!files.length) return;

    setIsProcessing(true);
    setNotice(`Processing ${files.length} uploaded file${files.length === 1 ? "" : "s"}...`);

    try {
      const processed = [];
      for (const file of files) {
        processed.push(await processUploadedFile(file));
      }

      const nextDocuments = validateDocuments([...documents, ...processed]);
      setDocuments(nextDocuments);
      setSelectedId(processed[0]?.id || selectedId);
      setNotice(`Added ${processed.length} document${processed.length === 1 ? "" : "s"} to review.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      event.target.value = "";
      setIsProcessing(false);
    }
  }

  function handleDocumentChange(documentId, updater) {
    setDocuments((current) => applyDocumentUpdate(current, documentId, updater));
  }

  function handleStatus(documentId, status) {
    setDocuments((current) => setDocumentStatus(current, documentId, status));
    setNotice(status === "Rejected" ? "Document rejected." : "Document status updated.");
  }

  function handleAddManual() {
    const manual = createEmptyDocument();
    setDocuments((current) => validateDocuments([manual, ...current]));
    setSelectedId(manual.id);
    setNotice("Manual document added.");
  }

  function handleClear() {
    setDocuments([]);
    setSelectedId("");
    setNotice("Workspace cleared.");
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Smart Document Processing</p>
          <h1>Review, validate, and save extracted business documents.</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="secondary-button" onClick={handleAddManual}>
            Add manual
          </button>
          <button type="button" onClick={handleLoadSamples} disabled={isProcessing}>
            {isProcessing ? "Processing..." : "Process sample dataset"}
          </button>
        </div>
      </header>

      <section className="upload-band">
        <label className="upload-target">
          <input
            type="file"
            multiple
            accept=".csv,.txt,.pdf,image/*"
            onChange={handleFiles}
          />
          <span>Upload CSV, TXT, PDF, or image files</span>
        </label>
        <p>{notice}</p>
      </section>

      <section className="dashboard-grid" aria-label="Document dashboard">
        <Metric label="Documents" value={metrics.total} />
        <Metric label="Needs review" value={metrics.needsReview} tone="warning" />
        <Metric label="Validated" value={metrics.validated} tone="success" />
        <Metric label="Rejected" value={metrics.rejected} tone="danger" />
      </section>

      <section className="workspace">
        <DocumentList
          documents={documents}
          selectedId={selectedDocument?.id || ""}
          onSelect={setSelectedId}
          onClear={handleClear}
        />
        <ReviewPanel
          document={selectedDocument}
          documentsCount={documents.length}
          currencyTotals={metrics.currencyTotals}
          onChange={handleDocumentChange}
          onStatus={handleStatus}
        />
      </section>
    </main>
  );
}

function Metric({ label, value, tone = "" }) {
  return (
    <article className={`metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function DocumentList({ documents, selectedId, onSelect, onClear }) {
  return (
    <aside className="document-list">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h2>Documents</h2>
        </div>
        <button type="button" className="ghost-button" onClick={onClear} disabled={!documents.length}>
          Clear
        </button>
      </div>

      <div className="table-frame">
        <table>
          <thead>
            <tr>
              <th>Document</th>
              <th>Status</th>
              <th>Issues</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {documents.length ? documents.map((document) => (
              <tr
                key={document.id}
                className={document.id === selectedId ? "selected-row" : ""}
                onClick={() => onSelect(document.id)}
              >
                <td>
                  <strong>{document.data.documentNumber || document.sourceName}</strong>
                  <span>{document.sourceType} | {document.data.supplierName || "Unknown supplier"}</span>
                </td>
                <td><StatusPill status={document.status} /></td>
                <td>{document.issues.length}</td>
                <td>{formatMoney(document.data.total, document.data.currency)}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan="4" className="empty-cell">No documents processed yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </aside>
  );
}

function ReviewPanel({ document, documentsCount, currencyTotals, onChange, onStatus }) {
  if (!document) {
    return (
      <section className="review-panel empty-state">
        <h2>Nothing to review yet</h2>
        <p>Process the sample dataset or upload files to populate the review queue.</p>
      </section>
    );
  }

  const data = document.data;

  function updateField(field, value) {
    onChange(document.id, (draft) => ({
      ...draft,
      data: { ...draft.data, [field]: value },
    }));
  }

  function updateAmountField(field, value) {
    onChange(document.id, (draft) => ({
      ...draft,
      data: { ...draft.data, [field]: value === "" ? "" : Number(value) },
    }));
  }

  function updateLineItem(itemId, field, value) {
    onChange(document.id, (draft) => ({
      ...draft,
      data: {
        ...draft.data,
        lineItems: draft.data.lineItems.map((item) => (
          item.id === itemId
            ? { ...item, [field]: ["quantity", "unitPrice", "total"].includes(field) ? Number(value) : value }
            : item
        )),
      },
    }));
  }

  function addLineItem() {
    onChange(document.id, (draft) => ({
      ...draft,
      data: {
        ...draft.data,
        lineItems: [
          ...draft.data.lineItems,
          {
            id: crypto.randomUUID(),
            description: "New item",
            quantity: 1,
            unitPrice: 0,
            total: 0,
          },
        ],
      },
    }));
  }

  function removeLineItem(itemId) {
    onChange(document.id, (draft) => ({
      ...draft,
      data: {
        ...draft.data,
        lineItems: draft.data.lineItems.filter((item) => item.id !== itemId),
      },
    }));
  }

  function recalculate() {
    onChange(document.id, (draft) => ({
      ...draft,
      data: recalculateAmounts(draft.data),
    }));
  }

  function confirmDocument() {
    onStatus(document.id, document.issues.some((issue) => issue.severity === "error") ? "Needs Review" : "Validated");
  }

  return (
    <section className="review-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Review Interface</p>
          <h2>{data.documentNumber || document.sourceName}</h2>
        </div>
        <StatusPill status={document.status} />
      </div>

      <div className="review-layout">
        <div className="form-panel">
          <div className="field-grid">
            <label>
              <span>Type</span>
              <select value={data.documentType} onChange={(event) => updateField("documentType", event.target.value)}>
                <option value="">Select type</option>
                <option value="invoice">Invoice</option>
                <option value="purchase_order">Purchase order</option>
              </select>
            </label>
            <label>
              <span>Supplier / company</span>
              <input value={data.supplierName} onChange={(event) => updateField("supplierName", event.target.value)} />
            </label>
            <label>
              <span>Document number</span>
              <input value={data.documentNumber} onChange={(event) => updateField("documentNumber", event.target.value)} />
            </label>
            <label>
              <span>Currency</span>
              <input value={data.currency} maxLength="3" onChange={(event) => updateField("currency", event.target.value.toUpperCase())} />
            </label>
            <label>
              <span>Issue date</span>
              <input type="date" value={data.issueDate} onChange={(event) => updateField("issueDate", event.target.value)} />
            </label>
            <label>
              <span>Due date</span>
              <input type="date" value={data.dueDate} onChange={(event) => updateField("dueDate", event.target.value)} />
            </label>
          </div>

          <div className="subsection-heading">
            <h3>Line items</h3>
            <button type="button" className="secondary-button" onClick={addLineItem}>Add item</button>
          </div>
          <div className="line-items">
            <div className="line-header">
              <span>Description</span>
              <span>Qty</span>
              <span>Unit</span>
              <span>Total</span>
              <span></span>
            </div>
            {data.lineItems.map((item) => (
              <div className="line-row" key={item.id}>
                <input value={item.description} onChange={(event) => updateLineItem(item.id, "description", event.target.value)} />
                <input type="number" value={item.quantity} onChange={(event) => updateLineItem(item.id, "quantity", event.target.value)} />
                <input type="number" value={item.unitPrice} onChange={(event) => updateLineItem(item.id, "unitPrice", event.target.value)} />
                <input type="number" value={item.total} onChange={(event) => updateLineItem(item.id, "total", event.target.value)} />
                <button type="button" className="icon-button" title="Remove line item" onClick={() => removeLineItem(item.id)}>x</button>
              </div>
            ))}
            {!data.lineItems.length && <p className="soft-note">No line items extracted.</p>}
          </div>

          <div className="totals-grid">
            <label>
              <span>Subtotal</span>
              <input type="number" value={data.subtotal} onChange={(event) => updateAmountField("subtotal", event.target.value)} />
            </label>
            <label>
              <span>Tax rate %</span>
              <input type="number" value={data.taxRate} onChange={(event) => updateAmountField("taxRate", event.target.value)} />
            </label>
            <label>
              <span>Tax</span>
              <input type="number" value={data.tax} onChange={(event) => updateAmountField("tax", event.target.value)} />
            </label>
            <label>
              <span>Total</span>
              <input type="number" value={data.total} onChange={(event) => updateAmountField("total", event.target.value)} />
            </label>
          </div>

          <div className="action-row">
            <button type="button" className="secondary-button" onClick={recalculate}>Recalculate totals</button>
            <button type="button" onClick={confirmDocument}>Confirm final</button>
            <button type="button" className="danger-button" onClick={() => onStatus(document.id, "Rejected")}>Reject</button>
          </div>
        </div>

        <aside className="inspection-panel">
          <IssueList issues={document.issues} />
          <SourcePreview document={document} />
          <CurrencyTotals totals={currencyTotals} documentsCount={documentsCount} />
        </aside>
      </div>
    </section>
  );
}

function IssueList({ issues }) {
  return (
    <section className="inspection-card">
      <h3>Validation issues</h3>
      {issues.length ? (
        <ul className="issue-list">
          {issues.map((issue, index) => (
            <li key={`${issue.field}-${index}`} className={issue.severity}>
              <strong>{issue.severity}</strong>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="success-copy">No validation issues detected.</p>
      )}
    </section>
  );
}

function SourcePreview({ document }) {
  return (
    <section className="inspection-card source-card">
      <h3>Source</h3>
      <dl>
        <div>
          <dt>File</dt>
          <dd>{document.sourceName}</dd>
        </div>
        <div>
          <dt>Format</dt>
          <dd>{document.sourceType}</dd>
        </div>
        <div>
          <dt>Imported</dt>
          <dd>{new Date(document.importedAt).toLocaleString()}</dd>
        </div>
      </dl>
      {document.previewUrl && document.sourceType === "Image" && (
        <img className="source-image" src={document.previewUrl} alt={document.sourceName} />
      )}
      {document.previewUrl && document.sourceType === "PDF" && (
        <iframe title={document.sourceName} src={document.previewUrl} />
      )}
      {document.rawText && (
        <pre>{document.rawText}</pre>
      )}
      {document.extractionNotes?.map((note) => (
        <p className="soft-note" key={note}>{note}</p>
      ))}
    </section>
  );
}

function CurrencyTotals({ totals, documentsCount }) {
  return (
    <section className="inspection-card">
      <h3>Totals by currency</h3>
      {Object.keys(totals).length ? (
        <div className="currency-stack">
          {Object.entries(totals).map(([currency, total]) => (
            <div key={currency}>
              <span>{currency}</span>
              <strong>{formatMoney(total, currency === "Unspecified" ? "" : currency)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="soft-note">{documentsCount ? "No currency values captured yet." : "No documents yet."}</p>
      )}
    </section>
  );
}

function StatusPill({ status }) {
  return <span className={`status-pill ${status.toLowerCase().replace(/\s+/g, "-")}`}>{status}</span>;
}

function buildMetrics(documents) {
  return {
    total: documents.length,
    needsReview: documents.filter((document) => document.status === "Needs Review").length,
    validated: documents.filter((document) => document.status === "Validated").length,
    rejected: documents.filter((document) => document.status === "Rejected").length,
    currencyTotals: documents.reduce((acc, document) => {
      if (document.status === "Rejected") return acc;
      const key = document.data.currency || "Unspecified";
      acc[key] = (acc[key] || 0) + Number(document.data.total || 0);
      return acc;
    }, {}),
  };
}

function loadStoredDocuments() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return validateDocuments(Array.isArray(stored) ? stored : []);
  } catch {
    return [];
  }
}

function serializeDocument(document) {
  return {
    ...document,
    previewUrl: document.previewUrl?.startsWith("blob:") ? "" : document.previewUrl,
  };
}

export default App;
