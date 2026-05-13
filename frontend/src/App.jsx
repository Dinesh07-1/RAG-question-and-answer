import { useState, useRef, useEffect } from "react";

const API = "http://localhost:8000";

export default function App() {
  const [docs, setDocs] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef();
  const chatEndRef = useRef();

  useEffect(() => {
    fetchDocs();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const fetchDocs = async () => {
    const res = await fetch(`${API}/documents`);
    const data = await res.json();
    setDocs(data.documents);
  };

  const handleUpload = async (file) => {
    if (!file || !file.name.endsWith(".pdf")) {
      alert("Please upload a PDF file.");
      return;
    }
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      const data = await res.json();
      if (data.success) {
        await fetchDocs();
        setSelectedDoc(data.doc_id);
        setMessages([{
          role: "system",
          text: `✅ "${data.filename}" uploaded — ${data.chunks_stored} chunks indexed from ${data.characters.toLocaleString()} characters. Ask me anything about it.`
        }]);
      }
    } catch (e) {
      alert("Upload failed. Make sure backend is running.");
    }
    setUploading(false);
  };

  const handleAsk = async () => {
    if (!question.trim() || loading) return;
    const q = question.trim();
    setQuestion("");
    setMessages(m => [...m, { role: "user", text: q }]);
    setLoading(true);
    try {
      const res = await fetch(`${API}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, doc_id: selectedDoc, top_k: 5 })
      });
      const data = await res.json();
      setMessages(m => [...m, {
        role: "assistant",
        text: data.answer,
        sources: data.sources
      }]);
    } catch (e) {
      setMessages(m => [...m, { role: "assistant", text: "⚠️ Error connecting to backend." }]);
    }
    setLoading(false);
  };

  const handleDelete = async (docId) => {
    await fetch(`${API}/documents/${docId}`, { method: "DELETE" });
    if (selectedDoc === docId) { setSelectedDoc(null); setMessages([]); }
    fetchDocs();
  };

  return (
    <div style={styles.root}>
      {/* Sidebar */}
      <aside style={styles.sidebar}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>⬡</span>
          <span style={styles.logoText}>DOCMIND</span>
        </div>

        <div
          style={{ ...styles.dropzone, ...(dragOver ? styles.dropzoneActive : {}) }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files[0]); }}
          onClick={() => fileRef.current.click()}
        >
          <input ref={fileRef} type="file" accept=".pdf" hidden onChange={e => handleUpload(e.target.files[0])} />
          {uploading ? (
            <div style={styles.uploadingText}>
              <div style={styles.spinner} />
              Indexing...
            </div>
          ) : (
            <>
              <div style={styles.uploadIcon}>↑</div>
              <div style={styles.uploadLabel}>Drop PDF here</div>
              <div style={styles.uploadSub}>or click to browse</div>
            </>
          )}
        </div>

        <div style={styles.docListLabel}>DOCUMENTS</div>
        <div style={styles.docList}>
          {docs.length === 0 && <div style={styles.noDoc}>No documents yet</div>}
          {docs.map(doc => (
            <div
              key={doc.doc_id}
              style={{ ...styles.docItem, ...(selectedDoc === doc.doc_id ? styles.docItemActive : {}) }}
              onClick={() => { setSelectedDoc(doc.doc_id); setMessages([]); }}
            >
              <div style={styles.docIcon}>📄</div>
              <div style={styles.docMeta}>
                <div style={styles.docName}>{doc.filename.replace(".pdf", "")}</div>
                <div style={styles.docInfo}>{doc.chunks} chunks</div>
              </div>
              <button style={styles.deleteBtn} onClick={e => { e.stopPropagation(); handleDelete(doc.doc_id); }}>×</button>
            </div>
          ))}
        </div>

        <div style={styles.sidebarFooter}>
          <span style={styles.stackTag}>FastAPI</span>
          <span style={styles.stackTag}>ChromaDB</span>
          <span style={styles.stackTag}>Claude</span>
        </div>
      </aside>

      {/* Main chat area */}
      <main style={styles.main}>
        {!selectedDoc ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyIcon}>⬡</div>
            <h2 style={styles.emptyTitle}>Upload a PDF to begin</h2>
            <p style={styles.emptySub}>Drop any PDF into the sidebar — DocMind will index it and let you query it with AI.</p>
          </div>
        ) : (
          <>
            <div style={styles.chatArea}>
              {messages.map((m, i) => (
                <div key={i} style={{ ...styles.msgRow, ...(m.role === "user" ? styles.msgRowUser : {}) }}>
                  {m.role !== "user" && <div style={styles.avatar}>⬡</div>}
                  <div style={{
                    ...styles.bubble,
                    ...(m.role === "user" ? styles.bubbleUser : m.role === "system" ? styles.bubbleSystem : styles.bubbleAI)
                  }}>
                    <p style={styles.bubbleText}>{m.text}</p>
                    {m.sources && (
                      <details style={styles.sources}>
                        <summary style={styles.sourcesSummary}>View {m.sources.length} source chunks</summary>
                        {m.sources.map((s, si) => (
                          <div key={si} style={styles.sourceChunk}>"{s.slice(0, 160)}..."</div>
                        ))}
                      </details>
                    )}
                  </div>
                  {m.role === "user" && <div style={styles.avatarUser}>U</div>}
                </div>
              ))}
              {loading && (
                <div style={styles.msgRow}>
                  <div style={styles.avatar}>⬡</div>
                  <div style={{ ...styles.bubble, ...styles.bubbleAI }}>
                    <div style={styles.typingDots}><span /><span /><span /></div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div style={styles.inputBar}>
              <input
                style={styles.input}
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleAsk()}
                placeholder="Ask anything about your document..."
              />
              <button style={styles.sendBtn} onClick={handleAsk} disabled={loading || !question.trim()}>
                {loading ? "..." : "Ask →"}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

const styles = {
  root: { display: "flex", height: "100vh", background: "#0a0a0f", color: "#e8e6e0", fontFamily: "'DM Mono', 'Courier New', monospace", overflow: "hidden" },
  sidebar: { width: 280, background: "#0f0f17", borderRight: "1px solid #1e1e2e", display: "flex", flexDirection: "column", padding: "24px 16px", gap: 16 },
  logo: { display: "flex", alignItems: "center", gap: 10, marginBottom: 8 },
  logoIcon: { fontSize: 24, color: "#7c6af7" },
  logoText: { fontSize: 16, fontWeight: 700, letterSpacing: "0.2em", color: "#e8e6e0" },
  dropzone: { border: "1.5px dashed #2a2a3e", borderRadius: 12, padding: "20px 12px", textAlign: "center", cursor: "pointer", transition: "all 0.2s", background: "#12121c" },
  dropzoneActive: { borderColor: "#7c6af7", background: "#17172a" },
  uploadIcon: { fontSize: 28, color: "#7c6af7", marginBottom: 6 },
  uploadLabel: { fontSize: 13, color: "#b0adc8", fontWeight: 600 },
  uploadSub: { fontSize: 11, color: "#555570", marginTop: 4 },
  uploadingText: { display: "flex", alignItems: "center", justifyContent: "center", gap: 10, color: "#7c6af7", fontSize: 13 },
  spinner: { width: 16, height: 16, border: "2px solid #7c6af7", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" },
  docListLabel: { fontSize: 10, letterSpacing: "0.15em", color: "#444460", marginTop: 4 },
  docList: { flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 },
  noDoc: { color: "#333350", fontSize: 12, textAlign: "center", marginTop: 12 },
  docItem: { display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, cursor: "pointer", border: "1px solid transparent", transition: "all 0.15s" },
  docItemActive: { background: "#1a1a2e", borderColor: "#7c6af7" },
  docIcon: { fontSize: 18 },
  docMeta: { flex: 1, overflow: "hidden" },
  docName: { fontSize: 12, color: "#c8c5e0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  docInfo: { fontSize: 10, color: "#555570", marginTop: 2 },
  deleteBtn: { background: "none", border: "none", color: "#444460", fontSize: 18, cursor: "pointer", lineHeight: 1 },
  sidebarFooter: { display: "flex", gap: 6, flexWrap: "wrap" },
  stackTag: { fontSize: 9, padding: "3px 8px", background: "#1a1a2e", borderRadius: 20, color: "#7c6af7", letterSpacing: "0.05em", border: "1px solid #2a2a3e" },
  main: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" },
  emptyState: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 },
  emptyIcon: { fontSize: 64, color: "#2a2a3e" },
  emptyTitle: { fontSize: 20, color: "#6060a0", fontWeight: 600, margin: 0 },
  emptySub: { fontSize: 13, color: "#333350", maxWidth: 320, textAlign: "center", lineHeight: 1.6 },
  chatArea: { flex: 1, overflowY: "auto", padding: "24px 28px", display: "flex", flexDirection: "column", gap: 20 },
  msgRow: { display: "flex", alignItems: "flex-start", gap: 12 },
  msgRowUser: { flexDirection: "row-reverse" },
  avatar: { width: 32, height: 32, background: "#1a1a2e", border: "1px solid #7c6af7", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, color: "#7c6af7", flexShrink: 0 },
  avatarUser: { width: 32, height: 32, background: "#7c6af7", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff", flexShrink: 0 },
  bubble: { maxWidth: "72%", borderRadius: 14, padding: "14px 18px" },
  bubbleAI: { background: "#12121c", border: "1px solid #1e1e2e" },
  bubbleUser: { background: "#7c6af7", color: "#fff" },
  bubbleSystem: { background: "#0f1f18", border: "1px solid #1e4030", color: "#4caf80" },
  bubbleText: { margin: 0, fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap" },
  sources: { marginTop: 12, borderTop: "1px solid #1e1e2e", paddingTop: 10 },
  sourcesSummary: { fontSize: 11, color: "#555570", cursor: "pointer", letterSpacing: "0.05em" },
  sourceChunk: { fontSize: 11, color: "#444460", marginTop: 8, fontStyle: "italic", lineHeight: 1.5, borderLeft: "2px solid #2a2a3e", paddingLeft: 8 },
  typingDots: { display: "flex", gap: 5, alignItems: "center", height: 20 },
  inputBar: { padding: "16px 28px", borderTop: "1px solid #1e1e2e", display: "flex", gap: 12 },
  input: { flex: 1, background: "#12121c", border: "1px solid #1e1e2e", borderRadius: 10, padding: "12px 16px", color: "#e8e6e0", fontSize: 14, fontFamily: "inherit", outline: "none" },
  sendBtn: { background: "#7c6af7", border: "none", borderRadius: 10, padding: "12px 22px", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", letterSpacing: "0.05em" },
};
