
import { useRef, useState } from "react";
import {
  FileText, Upload, Send, Bot, User, Loader2,
  Sparkles, X, ChevronDown, ChevronUp, BookOpen
} from "lucide-react";
import "./App.css";

const API =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

export default function App() {
  const [document, setDocument] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [expandedSources, setExpandedSources] = useState({});
  const fileRef = useRef(null);

  async function handleUpload(file) {
    if (!file) return;

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please select a PDF file.");
      return;
    }

    setError("");
    setUploading(true);
    setMessages([]);
    setDocument(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`${API}/api/upload`, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed.");

      setDocument(data);
    } catch (err) {
      setError(err.message || "Could not connect to the server.");
    } finally {
      setUploading(false);
    }
  }

  async function handleAsk(e) {
    e.preventDefault();

    if (!question.trim() || !document?.documentId || asking) return;

    const currentQuestion = question.trim();
    setQuestion("");

    setMessages((prev) => [
      ...prev,
      { role: "user", text: currentQuestion },
    ]);

    setAsking(true);
    setError("");

    try {
      const response = await fetch(`${API}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: document.documentId,
          question: currentQuestion,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not get an answer.");

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer || "No answer was returned.",
          sources: data.sources || [],
        },
      ]);
    } catch (err) {
      setError(err.message || "Could not connect to the server.");
    } finally {
      setAsking(false);
    }
  }

  function removeDocument() {
    setDocument(null);
    setMessages([]);
    setError("");
    setExpandedSources({});
    if (fileRef.current) fileRef.current.value = "";
  }

  function toggleSources(index) {
    setExpandedSources((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  }

  return (
    <main className="app">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-icon"><FileText size={22} /></span>
          <span>DocuMind<span className="brand-ai"> AI</span></span>
        </a>
        <span className="status"><span /> AI SYSTEM ONLINE</span>
      </header>

      <section className="hero">
        <div className="eyebrow">
          <Sparkles size={14} /> INTELLIGENT DOCUMENT ASSISTANT
        </div>
        <h1>Your documents.<br /><span>Understood.</span></h1>
        <p>
          Upload a PDF and ask questions. Get clear answers grounded in your
          document, powered by Retrieval-Augmented Generation.
        </p>
      </section>

      <section className="workspace">
        <div className="panel upload-panel">
          <div className="panel-heading">
            <div><span className="step">01</span><h2>Upload document</h2></div>
            <span className="muted">PDF · MAX 10 MB</span>
          </div>

          {!document ? (
            <div
              className={`dropzone ${uploading ? "busy" : ""}`}
              onClick={() => !uploading && fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleUpload(e.dataTransfer.files[0]);
              }}
            >
              {uploading
                ? <Loader2 className="spin" size={30} />
                : <Upload size={30} />}
              <strong>{uploading ? "Processing your PDF..." : "Drop your PDF here"}</strong>
              <span>or click to browse files</span>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,application/pdf"
                hidden
                onChange={(e) => {
                  handleUpload(e.target.files[0]);
                  e.target.value = "";
                }}
              />
              <small>PDF files only · Up to 10 MB</small>
            </div>
          ) : (
            <div className="file-card">
              <div className="pdf-icon"><FileText size={25} /></div>
              <div className="file-info">
                <strong>{document.filename}</strong>
                <span>
                  {document.pages} page(s) · {document.characters} characters ·
                  {" "}{document.chunks ?? "Ready"} chunk(s)
                </span>
                <span className="file-ready">✓ Successfully processed</span>
              </div>
              <button
                className="icon-button"
                onClick={removeDocument}
                title="Remove document"
              >
                <X size={18} />
              </button>
            </div>
          )}
        </div>

        <div className="panel chat-panel">
          <div className="panel-heading">
            <div><span className="step">02</span><h2>Ask your document</h2></div>
            <span className="muted">AI CHAT</span>
          </div>

          <div className="chat-area">
            {messages.length === 0 ? (
              <div className="empty-chat">
                <div className="bot-icon"><Bot size={28} /></div>
                <strong>
                  {document ? "Your document is ready!" : "Your AI assistant is ready"}
                </strong>
                <p>
                  {document
                    ? "Ask anything about the uploaded PDF."
                    : "Upload a PDF first. Then ask questions and explore its content."}
                </p>
                {document && (
                  <button
                    className="suggestion"
                    onClick={() => setQuestion("Summarize this document.")}
                  >
                    Summarize this document <span>→</span>
                  </button>
                )}
              </div>
            ) : (
              messages.map((msg, index) => (
                <div className={`message ${msg.role}`} key={index}>
                  <div className="avatar">
                    {msg.role === "assistant"
                      ? <Bot size={17} />
                      : <User size={17} />}
                  </div>

                  <div className="message-content">
                    <span>{msg.role === "assistant" ? "DOCUMIND AI" : "YOU"}</span>
                    <p>{msg.text}</p>

                    {msg.role === "assistant" && msg.sources?.length > 0 && (
                      <div className="sources-section">
                        <button
                          className="sources-toggle"
                          onClick={() => toggleSources(index)}
                        >
                          <BookOpen size={16} />
                          Sources ({msg.sources.length})
                          {expandedSources[index]
                            ? <ChevronUp size={16} />
                            : <ChevronDown size={16} />}
                        </button>

                        {expandedSources[index] && (
                          <div className="sources-list">
                            {msg.sources.map((source, sourceIndex) => (
                              <div className="source-card" key={sourceIndex}>
                                <div className="source-header">
                                  <strong>Chunk {source.chunk}</strong>
                                  <span>
                                    Similarity: {(source.score * 100).toFixed(1)}%
                                  </span>
                                </div>
                                <p>{source.text}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {asking && (
              <div className="thinking">
                <Loader2 className="spin" size={17} />
                Searching document and generating answer...
              </div>
            )}
          </div>

          <form className="question-form" onSubmit={handleAsk}>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                document
                  ? "Ask a question about your PDF..."
                  : "Upload a PDF to start asking..."
              }
              disabled={!document || asking}
            />
            <button
              type="submit"
              disabled={!document || !question.trim() || asking}
            >
              {asking
                ? <Loader2 className="spin" size={18} />
                : <Send size={18} />}
            </button>
          </form>

          <p className="chat-note">
            AI-generated responses can make mistakes. Verify important
            information against the original document.
          </p>
        </div>
      </section>

      {error && <div className="error-message">{error}</div>}

      <footer>
        BUILT WITH REACT · NODE.JS · GEMINI · RETRIEVAL-AUGMENTED GENERATION
      </footer>
    </main>
  );
}
