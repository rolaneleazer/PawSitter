import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Users,
  Search,
  Plus,
  Save,
  Trash2,
  MessageSquare,
  Phone,
  Mail,
  X,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import {
  CHAT_INTEREST_OPTIONS,
  CRM_STAGE_OPTIONS,
  type ChatConversationRecord,
  type ChatMessageRecord,
  type CrmContactRecord,
  type CrmStage,
} from "../lib/liveCrmIntegrationsTypes";

export function AdminCrmPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [contacts, setContacts] = useState<CrmContactRecord[]>([]);
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const id = Number(searchParams.get("contact"));
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  const [detailContact, setDetailContact] = useState<CrmContactRecord | null>(null);
  const [linkedConversations, setLinkedConversations] = useState<ChatConversationRecord[]>([]);
  const [linkedMessages, setLinkedMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Edit form for active contact
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editInterest, setEditInterest] = useState<string>(CHAT_INTEREST_OPTIONS[0]);
  const [editStage, setEditStage] = useState<CrmStage>("NEW");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Add manual customer modal
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newInterest, setNewInterest] = useState<string>(CHAT_INTEREST_OPTIONS[0]);
  const [newNotes, setNewNotes] = useState("");
  const [creating, setCreating] = useState(false);

  const getToken = useCallback(async () => {
    return (await user?.getIdToken()) || localStorage.getItem("pawshield_token") || "";
  }, [user]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const qs = new URLSearchParams();
      if (stageFilter !== "ALL") qs.set("stage", stageFilter);
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/v1/admin/crm/contacts?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.contacts || []) as CrmContactRecord[];
      setContacts(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(list[0].id);
      }
    } catch {
      addToast("Could not load CRM contacts", "error");
    } finally {
      setLoading(false);
    }
  }, [getToken, stageFilter, search, selectedId, addToast]);

  const loadContactDetail = useCallback(
    async (id: number) => {
      setLoadingDetail(true);
      try {
        const token = await getToken();
        const res = await fetch(`/api/v1/admin/crm/contacts/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        const c = data.contact as CrmContactRecord;
        setDetailContact(c);
        setLinkedConversations(data.conversations || []);
        setLinkedMessages(data.messages || []);
        setEditName(c.fullName);
        setEditMobile(c.mobileNumber);
        setEditInterest(c.interest);
        setEditStage(c.stage);
        setEditNotes(c.notes || "");
      } catch {
        addToast("Failed to load contact details", "error");
      } finally {
        setLoadingDetail(false);
      }
    },
    [getToken, addToast]
  );

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    if (selectedId) {
      loadContactDetail(selectedId);
    } else {
      setDetailContact(null);
      setLinkedConversations([]);
      setLinkedMessages([]);
    }
  }, [selectedId, loadContactDetail]);

  const handleSelectContact = (id: number) => {
    setSelectedId(id);
    setSearchParams({ contact: String(id) }, { replace: true });
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailContact) return;
    setSaving(true);
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/crm/contacts/${detailContact.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: editName,
          mobileNumber: editMobile,
          interest: editInterest,
          stage: editStage,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to save contact", "error");
        return;
      }
      setDetailContact(data.contact);
      setContacts((prev) =>
        prev.map((c) => (c.id === data.contact.id ? { ...c, ...data.contact } : c))
      );
      addToast("CRM contact updated", "success");
    } catch {
      addToast("Network error saving contact", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/v1/admin/crm/contacts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: newFullName,
          mobileNumber: newMobile,
          email: newEmail,
          interest: newInterest,
          notes: newNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || "Failed to add contact", "error");
        return;
      }
      addToast("Customer added to CRM", "success");
      setShowAddForm(false);
      setNewFullName("");
      setNewMobile("");
      setNewEmail("");
      setNewNotes("");
      await loadContacts();
      if (data.contact?.id) handleSelectContact(data.contact.id);
    } catch {
      addToast("Could not create contact", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!detailContact) return;
    try {
      const token = await getToken();
      const res = await fetch(`/api/v1/admin/crm/contacts/${detailContact.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        addToast("Failed to delete contact", "error");
        return;
      }
      addToast("CRM contact deleted", "success");
      const remaining = contacts.filter((c) => c.id !== detailContact.id);
      setContacts(remaining);
      setSelectedId(remaining[0]?.id || null);
    } catch {
      addToast("Could not delete contact", "error");
    }
  };

  const stageCounts = CRM_STAGE_OPTIONS.map((st) => ({
    ...st,
    count: contacts.filter((c) => c.stage === st.id).length,
  }));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Customer CRM</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage pet-owner and sitter leads captured from Live Chat with full linked conversation
            transcripts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/live-inbox"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Live Chat Inbox</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
          <button
            type="button"
            onClick={loadContacts}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Add Manual Contact Inline Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateContact}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Add Customer to CRM</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder="Full Name *"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
            <input
              type="tel"
              value={newMobile}
              onChange={(e) => setNewMobile(e.target.value)}
              placeholder="Mobile Number"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email Address *"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
            <select
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-teal-600"
            >
              {CHAT_INTEREST_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes (pet details, preferred dates, follow-up reminder...)"
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {creating ? "Saving..." : "Save Contact"}
            </button>
          </div>
        </form>
      )}

      {/* Pipeline Stage Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setStageFilter("ALL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              stageFilter === "ALL"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            All <span className="font-mono ml-1">{contacts.length}</span>
          </button>
          {stageCounts.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStageFilter(st.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                stageFilter === st.id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {st.label} <span className="font-mono ml-1">{st.count}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email, interest..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>
      </div>

      {/* Main Split: Contact Table + Detail & Linked Live Chat History */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Contacts List */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-400">Loading CRM pipeline...</div>
          ) : contacts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No CRM contacts yet</p>
              <p className="text-xs text-slate-400">
                Visitors who start a Live Chat are automatically added here with their full message
                history.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-3">Interest</th>
                    <th className="py-3 px-3">Stage</th>
                    <th className="py-3 px-3">Chats</th>
                    <th className="py-3 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {contacts.map((contact) => {
                    const active = contact.id === selectedId;
                    const stageLabel =
                      CRM_STAGE_OPTIONS.find((s) => s.id === contact.stage)?.label || contact.stage;
                    return (
                      <tr
                        key={contact.id}
                        onClick={() => handleSelectContact(contact.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? "bg-teal-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{contact.fullName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {contact.email}
                            {contact.mobileNumber ? ` · ${contact.mobileNumber}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                          {contact.interest}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-semibold text-slate-700">{stageLabel}</span>
                          <span className="text-slate-300 mx-1">·</span>
                          <span className="text-[10px] text-slate-400">
                            {contact.source === "LIVE_CHAT" ? "Live Chat" : "Manual"}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                          {contact.conversationCount || 0}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {new Date(contact.updatedAt).toLocaleDateString([], {
                            month: "short",
                            day: "numeric",
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Contact Inspector + Linked Live Chat Transcript */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          {!detailContact ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Select a customer from the table to manage pipeline stage, notes, and linked live chat
              messages.
            </div>
          ) : loadingDetail ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading customer profile...</div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{detailContact.fullName}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" />
                      {detailContact.email}
                    </span>
                    {detailContact.mobileNumber && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {detailContact.mobileNumber}
                      </span>
                    )}
                  </div>
                </div>
                {linkedConversations[0] && (
                  <Link
                    to={`/admin/live-inbox?conversation=${linkedConversations[0].id}`}
                    className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Reply in Inbox
                  </Link>
                )}
              </div>

              {/* Editable CRM Fields */}
              <form onSubmit={handleSaveContact} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={editMobile}
                      onChange={(e) => setEditMobile(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Interest
                    </label>
                    <select
                      value={editInterest}
                      onChange={(e) => setEditInterest(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-teal-600"
                    >
                      {CHAT_INTEREST_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Pipeline Stage
                    </label>
                    <select
                      value={editStage}
                      onChange={(e) => setEditStage(e.target.value as CrmStage)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-teal-600"
                    >
                      {CRM_STAGE_OPTIONS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    CRM Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Record pet breed, preferred dates, quoted rate, or follow-up steps..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 resize-none"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleDeleteContact}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? "Saving..." : "Save CRM Record"}</span>
                  </button>
                </div>
              </form>

              {/* Linked Live Chat Messages */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Linked Live Chat Messages ({linkedMessages.length})
                  </h3>
                  {linkedConversations.length > 0 && (
                    <span className="text-[11px] text-slate-400 font-mono">
                      {linkedConversations.length} thread
                      {linkedConversations.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>

                {linkedMessages.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No live chat messages recorded for this contact yet.
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
                    {linkedMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl text-xs border ${
                          m.senderRole === "ADMIN"
                            ? "bg-slate-900 text-white border-slate-900 ml-6"
                            : "bg-slate-50 text-slate-800 border-slate-200 mr-6"
                        }`}
                      >
                        <div
                          className={`text-[10px] mb-1 ${
                            m.senderRole === "ADMIN" ? "text-slate-300" : "text-slate-400"
                          }`}
                        >
                          {m.senderName} ·{" "}
                          {new Date(m.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
