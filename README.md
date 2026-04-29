# Smart Document Processing System

React implementation for the Mastery take-home task. The app ingests sample or uploaded business documents, extracts structured fields where possible, validates document math and metadata, provides a review/correction interface, and persists the workspace locally.

## Current Build

- React + Vite single-page app
- Processes the bundled dataset from `resources/`
- Deterministic extraction for CSV, TXT, and the provided ReportLab PDFs
- Image samples enter the same review workflow with preview and fixture text for the provided sample images
- Validation for missing fields, invalid dates, duplicate document numbers, line item math, subtotal, tax, and total mismatches
- Status workflow: Uploaded, Needs Review, Validated, Rejected
- Dashboard with status counts, issue counts, document totals, and totals grouped by currency
- Manual correction, line item editing, recalculation, confirm, reject, and localStorage persistence

## Setup

```bash
npm install
npm run dev
```

Then open the local URL printed by Vite.

## Build

```bash
npm run build
npm run preview
```

## Approach

The extraction pipeline lives in `src/documentEngine.js`. Each input is converted into a shared document model, then the validation engine runs across all documents so it can catch both per-document errors and duplicate numbers across the current workspace.

CSV and TXT parsing use small deterministic parsers. The sample PDFs are ReportLab-generated files with ASCII85 and Flate-compressed text streams, so the app decodes those streams in the browser and extracts text tokens without relying on a hosted AI service. Images are represented in the workflow with previews and sample fixture text; a production version would replace that fixture path with OCR.

## AI Tools Used

Built with assistance from Codex for repository inspection, implementation, and validation.

## Improvements I Would Make

- Add production OCR with Tesseract.js or a cloud OCR provider
- Replace the sample PDF decoder with a full PDF parser such as PDF.js
- Add backend persistence with user accounts and audit history
- Add API endpoints and OpenAPI documentation
- Add unit tests for extraction edge cases and validation rules
- Add Docker and a deployed public environment

---

## Original Task Brief
# Smart Document Processing System  
## Take-Home Engineering Task

---

## Overview

Build and deploy a system that processes real-world business documents (invoices and purchase orders), extracts structured data, validates it, and presents it through a simple interface.

This task evaluates your ability to:
- Work end-to-end
- Handle imperfect data
- Design flexible systems

---

## Input Data

- PDF documents (clean and semi-structured)
- Images (including messy / OCR-like)
- CSV files (structured)
- TXT files (semi-structured)

> **Note:** Some documents intentionally contain incorrect or incomplete data.

---

## Core Requirements

### 1. Document Ingestion
- Support at least 2 formats (PDF, Image, CSV, TXT)
- Allow file upload or processing of provided dataset

### 2. Data Extraction
Extract the following fields:
- Document type (invoice or purchase order)
- Supplier / company name
- Document number
- Issue date and due date
- Currency
- Line items
- Subtotal, tax, total

### 3. Validation Engine
- Detect incorrect totals
- Identify missing fields
- Validate dates
- Validate line item calculations
- Detect duplicate document numbers

### 4. Review Interface
- Display extracted data
- Highlight validation issues
- Allow manual corrections
- Confirm and save final version

### 5. Data Persistence
- Store processed documents
- Allow viewing previously processed data

### 6. Status Workflow
- Uploaded
- Needs Review
- Validated
- Rejected

### 7. Dashboard
- List documents
- Show statuses
- Display detected issues
- Optional: totals grouped by currency

### 8. Deployment
- Deploy the application
- Provide a public link

---

## Technical Freedom

You may use any programming language, framework, or database.

---

## AI Usage

AI tools are allowed, but you must:
- Understand your implementation
- Include your own validation logic

---

## Submission Requirements

- GitHub repository
- Live deployed application
- README with setup instructions
- Explanation of approach
- AI tools used
- Improvements you would make

---

## Bonus Points

- OCR support for images
- Handling messy inputs
- Clean UI/UX
- Unit tests
- Docker setup
- API documentation

---

## Time Expectation

This task is designed to be completed in approximately **3Ð5 days**.

---

## Important Note

Some documents are intentionally incorrect.

A strong solution not only extracts data, but also **detects and reports inconsistencies**.


## Submission

Please submit your completed task by sending:

- GitHub repository link  
- Live application link  

to: **careers@mastery.ba**

