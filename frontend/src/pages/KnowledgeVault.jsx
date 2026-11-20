import React, { useState, useEffect, useMemo, useCallback } from "react"
import {
  FolderIcon,
  FolderOpenIcon,
  FileTextIcon,
  SearchIcon,
  PlusIcon,
  LinkIcon,
  SparklesIcon,
  TrashIcon,
  RefreshIcon,
  ExternalLinkIcon,
  CheckCircleIcon,
  GraphIcon,
  LightbulbIcon,
  CalendarIcon,
  ChevronRightIcon,
  ChevronDownIcon,
} from "../components/common/Icons"
import {
  kbDocuments,
  getKbDocument,
  createKbDocument,
  updateKbDocument,
  deleteKbDocument,
  resolveKbDocument,
} from "../services/api"
import { MarkdownEditor } from "../components/common/MarkdownEditor"
import { MarkdownRenderer } from "../components/common/MarkdownRenderer"
import { Button, useToast, Skeleton, EmptyState } from "../components/common/ui"

const VAULT_FOLDERS = [
  { id: "Inbox", label: "Inbox", icon: "📥" },
  { id: "Research", label: "Research", icon: "🔬" },
  { id: "Technologies", label: "Technologies", icon: "⚡" },
  { id: "AI Models", label: "AI Models", icon: "🤖" },
  { id: "Frameworks", label: "Frameworks", icon: "🛠️" },
  { id: "Open Source", label: "Open Source", icon: "🌐" },
  { id: "Agentic AI", label: "Agentic AI", icon: "🧠" },
  { id: "MCP & Skills", label: "MCP & Skills", icon: "🧩" },
  { id: "Startup Ideas", label: "Startup Ideas", icon: "💡" },
  { id: "Projects", label: "Projects", icon: "🚀" },
  { id: "Learning Notes", label: "Learning Notes", icon: "📝" },
  { id: "Daily Notes", label: "Daily Notes", icon: "📅" },
  { id: "Reports", label: "Reports", icon: "📊" },
  { id: "Archives", label: "Archives", icon: "🗄️" },
]

export function KnowledgeVault({
  initialDocId = null,
  onNavigateToBrainstorm,
  onNavigateToIdeaVault,
  onNavigateToGraph,
}) {
  const toast = useToast()
  const [documents, setDocuments] = useState([])
  const [selectedDocId, setSelectedDocId] = useState(initialDocId)
  const [selectedDoc, setSelectedDoc] = useState(null)
  const [loadingList, setLoadingList] = useState(true)
  const [loadingDoc, setLoadingDoc] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [filterQuery, setFilterQuery] = useState("")
  const [collapsedFolders, setCollapsedFolders] = useState({})
  const [activeFolderFilter, setActiveFolderFilter] = useState("all")

  // Edit draft state
  const [draftTitle, setDraftTitle] = useState("")
  const [draftCategory, setDraftCategory] = useState("Research")
  const [draftContent, setDraftContent] = useState("")
  const [draftTags, setDraftTags] = useState("")
  const [draftSourceUrl, setDraftSourceUrl] = useState("")
  const [isSaving, setIsSaving] = useState(false)

  // Load documents list
  const loadDocuments = useCallback(async () => {
    try {
      setLoadingList(true)
      const res = await kbDocuments(150)
      if (res?.documents) {
        setDocuments(res.documents)
        // Select first doc if none selected
        if (!selectedDocId && res.documents.length > 0) {
          setSelectedDocId(res.documents[0].id)
        }
      }
    } catch (e) {
      toast.show("Failed to load Knowledge Vault documents", "error")
    } finally {
      setLoadingList(false)
    }
  }, [selectedDocId, toast])

  useEffect(() => {
    loadDocuments()
  }, [])

  // Load single document detail
  const loadDocumentDetail = useCallback(async (docId) => {
    if (!docId) return
    try {
      setLoadingDoc(true)
      const doc = await getKbDocument(docId)
      if (doc) {
        setSelectedDoc(doc)
        setDraftTitle(doc.title)
        setDraftCategory(doc.category || "Research")
        setDraftContent(doc.content || "")
        setDraftTags(Array.isArray(doc.tags) ? doc.tags.join(", ") : "")
        setDraftSourceUrl(doc.source_url || "")
        setIsEditing(false)
      }
    } catch (e) {
      toast.show("Could not load document content", "error")
    } finally {
      setLoadingDoc(false)
    }
  }, [toast])

  useEffect(() => {
    if (selectedDocId) {
      loadDocumentDetail(selectedDocId)
    }
  }, [selectedDocId, loadDocumentDetail])

  // Save document changes
  const handleSaveDocument = async () => {
    if (!draftTitle.trim()) {
      toast.show("Document title cannot be empty", "warning")
      return
    }

    try {
      setIsSaving(true)
      const tagsArray = draftTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

      if (selectedDocId === "new") {
        // Create new
        const created = await createKbDocument({
          title: draftTitle.trim(),
          content: draftContent,
          category: draftCategory,
          source_url: draftSourceUrl.trim() || null,
          tags: tagsArray,
        })
        toast.show("Note created in vault", "success")
        setSelectedDocId(created.id)
        loadDocuments()
      } else {
        // Update existing
        const updated = await updateKbDocument(selectedDocId, {
          title: draftTitle.trim(),
          content: draftContent,
          category: draftCategory,
          source_url: draftSourceUrl.trim() || null,
          tags: tagsArray,
        })
        toast.show("Note saved to vault", "success")
        setSelectedDoc(updated)
        setIsEditing(false)
        loadDocuments()
      }
    } catch (e) {
      toast.show("Failed to save document", "error")
    } finally {
      setIsSaving(false)
    }
  }

  // Delete document
  const handleDeleteDocument = async () => {
    if (!selectedDocId || selectedDocId === "new") return
    if (!window.confirm(`Delete "${selectedDoc?.title}" from Knowledge Vault?`)) return

    try {
      await deleteKbDocument(selectedDocId)
      toast.show("Document deleted from vault", "info")
      setSelectedDoc(null)
      setSelectedDocId(null)
      loadDocuments()
    } catch (e) {
      toast.show("Failed to delete document", "error")
    }
  }

  // Create new blank note
  const handleCreateNewNote = (folder = "Research") => {
    setSelectedDocId("new")
    setSelectedDoc({
      id: "new",
      title: "Untitled Note",
      content: "# Untitled Note\n\nWrite your thoughts, findings, or link to [[Concepts]]...\n",
      category: folder,
      tags: [],
      backlinks: [],
      outgoing_links: [],
    })
    setDraftTitle("Untitled Note")
    setDraftCategory(folder)
    setDraftContent("# Untitled Note\n\nWrite your thoughts, findings, or link to [[Concepts]]...\n")
    setDraftTags("")
    setDraftSourceUrl("")
    setIsEditing(true)
  }

  // Create Daily Note
  const handleCreateDailyNote = () => {
    const today = new Date().toISOString().split("T")[0]
    const title = `Daily Note — ${today}`
    setSelectedDocId("new")
    setSelectedDoc({
      id: "new",
      title,
      content: `# ${title}\n\n## Focus & Objectives\n- [ ] Research top trending AI frameworks\n- [ ] Validate new startup hypothesis\n\n## Key Discoveries & Notes\n- Connected to [[Agentic AI]] and [[LangGraph]]\n\n## Reflection\n`,
      category: "Daily Notes",
      tags: ["daily", "focus"],
      backlinks: [],
      outgoing_links: ["Agentic AI", "LangGraph"],
    })
    setDraftTitle(title)
    setDraftCategory("Daily Notes")
    setDraftContent(`# ${title}\n\n## Focus & Objectives\n- [ ] Research top trending AI frameworks\n- [ ] Validate new startup hypothesis\n\n## Key Discoveries & Notes\n- Connected to [[Agentic AI]] and [[LangGraph]]\n\n## Reflection\n`)
    setDraftTags("daily, focus")
    setDraftSourceUrl("")
    setIsEditing(true)
  }

  // Cross-workspace event listener to open specific vault doc or create new/daily notes
  useEffect(() => {
    const handleVaultEvent = (e) => {
      const { docId, isNew, openDailyNote, folder } = e.detail || {}
      if (docId) {
        setSelectedDocId(docId)
        loadDocumentDetail(docId)
      } else if (openDailyNote) {
        handleCreateDailyNote()
      } else if (isNew) {
        handleCreateNewNote(folder || "Research")
      }
    }
    window.addEventListener("ag-open-vault-doc", handleVaultEvent)
    return () => window.removeEventListener("ag-open-vault-doc", handleVaultEvent)
  }, [loadDocumentDetail])

  // Wiki Link click handler: resolves link or prompts to create
  const handleWikiLinkClick = async (targetTitle) => {
    try {
      const res = await resolveKbDocument(targetTitle)
      if (res?.exists && res.document) {
        setSelectedDocId(res.document.id)
      } else {
        // Document does not exist yet -> create note with this title!
        if (window.confirm(`Note "[[${targetTitle}]]" does not exist yet. Would you like to create it in the vault?`)) {
          setSelectedDocId("new")
          const newContent = `# ${targetTitle}\n\nNote initialized from internal link [[${selectedDoc?.title || "Parent Note"}]].\n`
          setDraftTitle(targetTitle)
          setDraftCategory(selectedDoc?.category || "Research")
          setDraftContent(newContent)
          setDraftTags("")
          setDraftSourceUrl("")
          setIsEditing(true)
        }
      }
    } catch (e) {
      toast.show(`Could not resolve link [[${targetTitle}]]`, "warning")
    }
  }

  // Categorize documents into folders dynamically
  const documentsByFolder = useMemo(() => {
    const map = {}
    VAULT_FOLDERS.forEach((f) => {
      map[f.id] = []
    })

    const normalizeCategory = (cat) => {
      if (!cat) return "Research"
      const lower = cat.toLowerCase()
      if (lower.includes("agent") || lower.includes("agentic")) return "Agentic AI"
      if (lower.includes("model") || lower.includes("llm") || lower.includes("dataset")) return "AI Models"
      if (lower.includes("framework") || lower.includes("library")) return "Frameworks"
      if (lower.includes("mcp") || lower.includes("skill")) return "MCP & Skills"
      if (lower.includes("idea") || lower.includes("startup")) return "Startup Ideas"
      if (lower.includes("project") || lower.includes("blueprint")) return "Projects"
      if (lower.includes("daily")) return "Daily Notes"
      if (lower.includes("learn") || lower.includes("growth")) return "Learning Notes"
      if (lower.includes("open") || lower.includes("repo")) return "Open Source"
      if (lower.includes("tech") || lower.includes("tool")) return "Technologies"
      return "Research"
    }

    const filtered = filterQuery.trim()
      ? documents.filter(
          (d) =>
            d.title.toLowerCase().includes(filterQuery.toLowerCase()) ||
            (d.category && d.category.toLowerCase().includes(filterQuery.toLowerCase()))
        )
      : documents

    filtered.forEach((doc) => {
      const folderKey = normalizeCategory(doc.category)
      if (!map[folderKey]) map[folderKey] = []
      map[folderKey].push(doc)
    })

    return map
  }, [documents, filterQuery])

  const toggleFolder = (folderId) => {
    setCollapsedFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }))
  }

  return (
    <div className="obsidian-vault">
      {/* Left Pane: Vault File Explorer */}
      <div className="obsidian-vault__explorer">
        <div className="obsidian-vault__explorer-header">
          <div className="obsidian-vault__explorer-title">
            <FolderOpenIcon size={14} color="var(--obsidian-accent, #A78BFA)" />
            <span>VAULT FILES</span>
            <span className="obsidian-vault__count">{documents.length}</span>
          </div>
          <div className="obsidian-vault__explorer-actions">
            <button
              type="button"
              className="obsidian-btn-sm"
              onClick={handleCreateDailyNote}
              title="New Daily Note (YYYY-MM-DD)"
            >
              <CalendarIcon size={12} />
              <span>Daily</span>
            </button>
            <button
              type="button"
              className="obsidian-btn-sm obsidian-btn-sm--accent"
              onClick={() => handleCreateNewNote("Research")}
              title="Create new note"
            >
              <PlusIcon size={12} />
              <span>Note</span>
            </button>
          </div>
        </div>

        {/* Filter input */}
        <div className="obsidian-vault__filter-wrap">
          <SearchIcon size={12} color="var(--obsidian-text-faint, #727681)" />
          <input
            type="text"
            className="obsidian-vault__filter-input"
            placeholder="Search vault notes..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
          />
        </div>

        {/* Folder Tree */}
        <div className="obsidian-vault__tree">
          {VAULT_FOLDERS.map((folder) => {
            const folderDocs = documentsByFolder[folder.id] || []
            const isCollapsed = Boolean(collapsedFolders[folder.id])
            if (activeFolderFilter !== "all" && activeFolderFilter !== folder.id) return null

            return (
              <div key={folder.id} className="obsidian-vault__folder">
                <div
                  className="obsidian-vault__folder-header"
                  onClick={() => toggleFolder(folder.id)}
                >
                  <span className="obsidian-vault__chevron">
                    {isCollapsed ? <ChevronRightIcon size={11} /> : <ChevronDownIcon size={11} />}
                  </span>
                  <span className="obsidian-vault__folder-icon">{folder.icon}</span>
                  <span className="obsidian-vault__folder-name">{folder.label}</span>
                  <span className="obsidian-vault__folder-count">{folderDocs.length}</span>
                </div>

                {!isCollapsed && (
                  <div className="obsidian-vault__folder-items">
                    {folderDocs.length === 0 ? (
                      <div className="obsidian-vault__empty-folder">Empty folder</div>
                    ) : (
                      folderDocs.map((doc) => {
                        const isSelected = selectedDocId === doc.id
                        return (
                          <div
                            key={doc.id}
                            className={`obsidian-vault__doc-item ${isSelected ? "is-selected" : ""}`}
                            onClick={() => setSelectedDocId(doc.id)}
                          >
                            <FileTextIcon size={13} />
                            <span className="obsidian-vault__doc-title">{doc.title}</span>
                          </div>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Center Pane: Document Reader & Editor */}
      <div className="obsidian-vault__workspace">
        {loadingDoc ? (
          <div className="obsidian-vault__loading">
            <Skeleton variant="title" />
            <Skeleton variant="card" />
          </div>
        ) : !selectedDoc ? (
          <div className="obsidian-vault__empty-workspace">
            <div className="obsidian-vault__welcome">
              <FolderIcon size={42} color="var(--obsidian-accent, #A78BFA)" />
              <h2>Knowledge Vault</h2>
              <p>
                Select a document from the vault explorer or create a new note with{" "}
                <code>[[WikiLinks]]</code>.
              </p>
              <div className="obsidian-vault__welcome-actions">
                <Button variant="primary" onClick={() => handleCreateNewNote("Research")}>
                  <PlusIcon size={14} />
                  <span>Create Note</span>
                </Button>
                <Button variant="secondary" onClick={handleCreateDailyNote}>
                  <CalendarIcon size={14} />
                  <span>Open Daily Note</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="obsidian-vault__doc">
            {/* Document Header & Metadata Bar */}
            <div className="obsidian-vault__doc-header">
              <div className="obsidian-vault__doc-title-row">
                {isEditing ? (
                  <input
                    type="text"
                    className="obsidian-vault__title-input"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Document Title..."
                  />
                ) : (
                  <h1 className="obsidian-vault__doc-title">{selectedDoc.title}</h1>
                )}

                <div className="obsidian-vault__doc-controls">
                  {isEditing ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (selectedDocId === "new") {
                            setSelectedDoc(null)
                            setSelectedDocId(null)
                          }
                          setIsEditing(false)
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleSaveDocument}
                        disabled={isSaving}
                      >
                        <CheckCircleIcon size={13} />
                        <span>{isSaving ? "Saving..." : "Save Note"}</span>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setIsEditing(true)}
                      >
                        Edit Note
                      </Button>
                      <button
                        type="button"
                        className="obsidian-icon-btn"
                        onClick={handleDeleteDocument}
                        title="Delete note"
                      >
                        <TrashIcon size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Metadata strip */}
              <div className="obsidian-vault__meta-strip">
                <div className="obsidian-vault__meta-item">
                  <span className="obsidian-vault__meta-label">Folder:</span>
                  {isEditing ? (
                    <select
                      className="obsidian-select-sm"
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value)}
                    >
                      {VAULT_FOLDERS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="obsidian-vault__folder-pill">
                      {selectedDoc.category || "Research"}
                    </span>
                  )}
                </div>

                <div className="obsidian-vault__meta-item">
                  <span className="obsidian-vault__meta-label">Tags:</span>
                  {isEditing ? (
                    <input
                      type="text"
                      className="obsidian-input-sm"
                      value={draftTags}
                      onChange={(e) => setDraftTags(e.target.value)}
                      placeholder="comma-separated tags..."
                    />
                  ) : (
                    <div className="obsidian-vault__tags-list">
                      {Array.isArray(selectedDoc.tags) && selectedDoc.tags.length > 0 ? (
                        selectedDoc.tags.map((t, idx) => (
                          <span key={idx} className="obsidian-tag">
                            #{t}
                          </span>
                        ))
                      ) : (
                        <span className="obsidian-text-faint">No tags</span>
                      )}
                    </div>
                  )}
                </div>

                {selectedDoc.source_url && (
                  <div className="obsidian-vault__meta-item">
                    <span className="obsidian-vault__meta-label">Source:</span>
                    <a
                      href={selectedDoc.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="obsidian-vault__source-link"
                    >
                      <span>External Source</span>
                      <ExternalLinkIcon size={11} />
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Document Content */}
            <div className="obsidian-vault__doc-body">
              {isEditing ? (
                <MarkdownEditor
                  value={draftContent}
                  onChange={setDraftContent}
                  onWikiLinkClick={handleWikiLinkClick}
                  minHeight="450px"
                />
              ) : (
                <MarkdownRenderer
                  content={selectedDoc.content}
                  onWikiLinkClick={handleWikiLinkClick}
                />
              )}
            </div>

            {/* Connected Knowledge Footer: Outgoing Links & Backlinks */}
            {!isEditing && (
              <div className="obsidian-vault__connections">
                {/* Outgoing Wiki Links */}
                <div className="obsidian-vault__conn-section">
                  <div className="obsidian-vault__conn-header">
                    <LinkIcon size={13} color="var(--obsidian-accent, #A78BFA)" />
                    <span>OUTGOING INTERNAL LINKS</span>
                    <span className="obsidian-badge-sm">
                      {selectedDoc.outgoing_links?.length || 0}
                    </span>
                  </div>
                  {selectedDoc.outgoing_links?.length > 0 ? (
                    <div className="obsidian-vault__link-pills">
                      {selectedDoc.outgoing_links.map((linkTitle, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="obsidian-wiki-pill"
                          onClick={() => handleWikiLinkClick(linkTitle)}
                        >
                          <span>[[{linkTitle}]]</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="obsidian-conn-empty">
                      No outgoing wiki links yet. Use <code>[[Note Title]]</code> in your content to connect concepts.
                    </p>
                  )}
                </div>

                {/* Incoming Backlinks */}
                <div className="obsidian-vault__conn-section">
                  <div className="obsidian-vault__conn-header">
                    <LinkIcon size={13} color="var(--obsidian-blue, #7AA2F7)" />
                    <span>INCOMING BACKLINKS</span>
                    <span className="obsidian-badge-sm">
                      {selectedDoc.backlinks?.length || 0}
                    </span>
                  </div>
                  {selectedDoc.backlinks?.length > 0 ? (
                    <div className="obsidian-vault__backlinks-list">
                      {selectedDoc.backlinks.map((bl) => (
                        <div
                          key={bl.id}
                          className="obsidian-backlink-card"
                          onClick={() => setSelectedDocId(bl.id)}
                        >
                          <div className="obsidian-backlink-card__title">
                            <FileTextIcon size={12} />
                            <span>{bl.title}</span>
                            <span className="obsidian-backlink-card__cat">{bl.category}</span>
                          </div>
                          {bl.snippet && (
                            <p className="obsidian-backlink-card__snippet">{bl.snippet}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="obsidian-conn-empty">
                      No documents currently mention or link to this note.
                    </p>
                  )}
                </div>

                {/* Contextual Intelligence Actions */}
                <div className="obsidian-vault__doc-actions-strip">
                  <span className="obsidian-doc-action-kicker">CROSS-WORKSPACE ACTIONS:</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onNavigateToBrainstorm?.(
                        `Investigate technologies and patterns related to: ${selectedDoc.title}`
                      )
                    }
                  >
                    <SparklesIcon size={12} />
                    <span>Deep Agent Investigation</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateToIdeaVault?.()}
                  >
                    <LightbulbIcon size={12} />
                    <span>Synthesize Startup Idea</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateToGraph?.()}
                  >
                    <GraphIcon size={12} />
                    <span>View in Knowledge Graph</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
