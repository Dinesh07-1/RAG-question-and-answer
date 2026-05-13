from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import chromadb
from chromadb.utils import embedding_functions
from groq import Groq
import pdfplumber
import uuid
import os
import io

load_dotenv()

app = FastAPI(title="RAG Document Q&A")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ChromaDB setup
chroma_client = chromadb.Client()
ef = embedding_functions.DefaultEmbeddingFunction()
collection = chroma_client.get_or_create_collection(
    name="documents",
    embedding_function=ef
)

# Groq client
client = Groq(api_key=os.environ.get("GROQ_API_KEY"))

uploaded_docs: list[dict] = []


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 50) -> list[str]:
    words = text.split()
    chunks = []
    for i in range(0, len(words), chunk_size - overlap):
        chunk = " ".join(words[i:i + chunk_size])
        if chunk:
            chunks.append(chunk)
    return chunks


@app.post("/upload")
async def upload_pdf(file: UploadFile = File(...)):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    content = await file.read()
    doc_id = str(uuid.uuid4())

    text = ""
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"

    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract text from PDF.")

    chunks = chunk_text(text)
    ids = [f"{doc_id}_{i}" for i in range(len(chunks))]
    metadatas = [{"doc_id": doc_id, "filename": file.filename, "chunk": i} for i in range(len(chunks))]

    collection.add(documents=chunks, ids=ids, metadatas=metadatas)

    doc_info = {"doc_id": doc_id, "filename": file.filename, "chunks": len(chunks), "characters": len(text)}
    uploaded_docs.append(doc_info)

    return {"success": True, "doc_id": doc_id, "filename": file.filename, "chunks_stored": len(chunks), "characters": len(text)}


class QueryRequest(BaseModel):
    question: str
    doc_id: str | None = None
    top_k: int = 5


@app.post("/query")
async def query_document(req: QueryRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    where = {"doc_id": req.doc_id} if req.doc_id else None

    results = collection.query(
        query_texts=[req.question],
        n_results=min(req.top_k, collection.count() or 1),
        where=where
    )

    if not results["documents"][0]:
        raise HTTPException(status_code=404, detail="No documents found. Please upload a PDF first.")

    context = "\n\n---\n\n".join(results["documents"][0])

    prompt = f"""You are a helpful assistant answering questions based on the provided document context.

CONTEXT FROM DOCUMENT:
{context}

QUESTION: {req.question}

Answer the question based only on the context above. If the answer is not in the context, say "I couldn't find that information in the document." Be concise and accurate."""

    response = client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=1024
    )

    return {
        "answer": response.choices[0].message.content,
        "sources": results["documents"][0],
        "metadatas": results["metadatas"][0]
    }


@app.get("/documents")
async def list_documents():
    return {"documents": uploaded_docs, "total": len(uploaded_docs)}


@app.delete("/documents/{doc_id}")
async def delete_document(doc_id: str):
    results = collection.get(where={"doc_id": doc_id})
    if results["ids"]:
        collection.delete(ids=results["ids"])
    global uploaded_docs
    uploaded_docs = [d for d in uploaded_docs if d["doc_id"] != doc_id]
    return {"success": True, "deleted": doc_id}


@app.get("/health")
async def health():
    return {"status": "ok", "docs_indexed": len(uploaded_docs)}
