
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const crypto = require("crypto");
const { PDFParse } = require("pdf-parse");
const { GoogleGenAI } = require("@google/genai");

const app = express();

app.use(cors());
app.use(express.json());

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Store uploaded documents temporarily in memory
const documents = new Map();
function splitIntoChunks(text, chunkSize = 1000, overlap = 150) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    const content = text.slice(start, start + chunkSize).trim();

    if (content) {
      chunks.push({
        id: chunks.length + 1,
        text: content,
      });
    }

    start += chunkSize - overlap;
  }

  return chunks;
}

async function embedText(text) {
  const result = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
  });

  const vector = result.embeddings?.[0]?.values;

  if (!vector) {
    throw new Error("Gemini did not return an embedding.");
  }

  return vector;
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
// Configure PDF upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter: (req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" ||
      file.mimetype === "application/octet-stream";

    const hasPdfExtension = file.originalname
      .toLowerCase()
      .endsWith(".pdf");

    if (isPdf && hasPdfExtension) {
      return cb(null, true);
    }

    cb(new Error("Only PDF files are allowed."));
  },
});

// Health check
app.get("/", (req, res) => {
  res.json({
    message: "DocuMind AI backend is running!",
  });
});

// Test Gemini connection
app.post("/api/test-ai", async (req, res) => {
  try {
    const { question } = req.body;

    if (!question || typeof question !== "string") {
      return res.status(400).json({
        error: "Please provide a question.",
      });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: question,
    });

    res.json({
      success: true,
      answer: response.text,
    });
  } catch (error) {
    console.error("Gemini error:", error.message);

    res.status(500).json({
      error: "AI request failed.",
    });
  }
});

// Upload and extract PDF text
app.post("/api/upload", upload.single("file"), async (req, res) => {
  let parser;

  try {
    if (!req.file) {
      return res.status(400).json({
        error: "Please upload a PDF file.",
      });
    }

    // Verify actual PDF signature
    const header = req.file.buffer
      .subarray(0, 1024)
      .toString("latin1");

    if (!header.includes("%PDF-")) {
      return res.status(400).json({
        error: "Invalid PDF file.",
      });
    }

    parser = new PDFParse({
      data: req.file.buffer,
    });

    const result = await parser.getText();

    const extractedText = result.text.trim();

    if (!extractedText) {
      return res.status(422).json({
        error: "No selectable text found. Scanned PDFs require OCR.",
      });
    }

    const documentId = crypto.randomUUID();

    // Keep only the five most recent documents
    if (documents.size >= 5) {
      const oldestId = documents.keys().next().value;
      documents.delete(oldestId);
    }

    const chunks = splitIntoChunks(extractedText);

for (const chunk of chunks) {
  chunk.embedding = await embedText(chunk.text);
}

documents.set(documentId, {
  filename: req.file.originalname,
  text: extractedText,
  pages: result.total,
  chunks,
});

    res.json({
      success: true,
      chunks: chunks.length,
      message: "PDF uploaded and text extracted successfully!",
      documentId,
      filename: req.file.originalname,
      pages: result.total,
      characters: extractedText.length,
      preview: extractedText.slice(0, 500),
    });

  } catch (error) {
    console.error("PDF extraction error:", error.message);

    res.status(500).json({
      error: "Unable to process this PDF.",
    });

  } finally {
    if (parser) {
      await parser.destroy();
    }
  }
});

// Handle upload errors
app.post("/api/chat", async (req, res) => {
  try {
    const { documentId, question } = req.body;

    if (!documentId || !question?.trim()) {
      return res.status(400).json({
        error: "Document ID and question are required.",
      });
    }

    const document = documents.get(documentId);

    if (!document) {
      return res.status(404).json({
        error: "Document not found. Please upload it again.",
      });
    }

    const questionEmbedding = await embedText(question);

    const relevantChunks = document.chunks
      .map((chunk) => ({
        ...chunk,
        score: cosineSimilarity(questionEmbedding, chunk.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const context = relevantChunks
      .map((chunk) => `[Chunk ${chunk.id}]\n${chunk.text}`)
      .join("\n\n");

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `
You are DocuMind AI, a document question-answering assistant.

Answer the user's question using ONLY the provided document context.
If the answer is not present in the context, clearly say:
"I couldn't find that information in the uploaded document."

Do not invent facts.
Cite the supporting chunk numbers, for example [Chunk 1].

DOCUMENT CONTEXT:
${context}

USER QUESTION:
${question}
`,
    });

    res.json({
      success: true,
      answer: response.text,
      sources: relevantChunks.map((chunk) => ({
        chunk: chunk.id,
        text: chunk.text.slice(0, 250),
        score: Number(chunk.score.toFixed(4)),
      })),
    });
  } catch (error) {
    console.error("RAG error:", error.message);
    res.status(500).json({
      error: "Unable to answer this question. Please try again.",
    });
  }
});
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;

    return res.status(status).json({
      error:
        err.code === "LIMIT_FILE_SIZE"
          ? "PDF must be smaller than 10 MB."
          : err.message,
    });
  }

  if (err) {
    return res.status(400).json({
      error: err.message,
    });
  }

  next();
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`DocuMind AI running on port ${PORT}`);
});
