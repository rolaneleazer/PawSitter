import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../lib/AuthContext";
import { useToast } from "../components/ToastContext";
import { generateStrongPassword } from "../lib/runtimeEnv";
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Ban,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileCheck,
  Key,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  PawPrint,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";

type UserRole = "PET_OWNER" | "PET_SITTER" | "ADMIN";
type RoleFilter = "ALL" | "PET_OWNER" | "PET_SITTER" | "ADMIN" | "SUSPENDED";
type DrawerTab = "PROFILE" | "VERIFICATION" | "ACTIVITY";

interface AdminUserRow {
  id: number;
  uid: string;
  name: string | null;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  email: string;
  role: UserRole;
  isVerified: boolean;
  isSuspended: boolean;
  suspensionReason: string | null;
  suspendedAt: string | null;
  phone: string | null;
  countryCode: string | null;
  profilePicture: string | null;
  createdAt: string;
}

interface UserDetailPayload {
  user: AdminUserRow;
  sitterProfile: {
    id: number;
    bio: string;
    experienceDetails: string;
    serviceRadiusMiles: number;
    rating: number | null;
    sitterTier: string;
    rateApprovalStatus: string;
    maxPetsPerBooking: number;
    createdAt: string;
  } | null;
  kycSubmission: {
    id: number;
    legalName: string;
    mobileNumber: string;
    city: string;
    province: string;
    idType: string;
    idNumber: string;
    idFrontUrl: string;
    idBackUrl: string;
    selfieWithIdUrl: string;
    bankName: string;
    bankAccountName: string;
    bankAccountNumber: string;
    status: string;
    adminNotes: string;
    reviewedAt: string | null;
    createdAt: string | null;
  } | null;
  pets: Array<{
    id: number;
    name: string;
    type: string;
    breed: string;
    age: number | null;
    weight: number | null;
    photoUrl: string;
    foodType: string;
    otherNotes: string;
    createdAt: string;
  }>;
  bookings: Array<{
    id: number;
    roleInBooking: "OWNER" | "SITTER";
    status: string;
    startTime: string;
    endTime: string;
    totalAmountCents: number;
    counterpartName: string;
    locationAddress: string;
    createdAt: string;
  }>;
  stats: {
    petsCount: number;
    bookingsCount: number;
    completedBookingsCount: number;
  };
}

interface DrawerEditDraft {
  id: number;
  name: string;
  firstName: string;
  middleName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
  profilePicture: string;
  role: UserRole;
  isVerified: boolean;
  isSuspended: boolean;
  suspensionReason: string;
}

const COUNTRY_CODES = ["+63", "+1", "+44", "+61", "+65", "+64", "+81", "+971"];

function getUserInitials(name?: string | null, email?: string | null): string {
  const src = (name || email || "U").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function formatPhpFromCents(cents: number): string {
  const amount = Number(cents || 0) / 100;
  return `₱${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function roleDisplayLabel(role: string): string {
  if (role === "ADMIN") return "Admin";
  if (role === "PET_SITTER") return "Pet Sitter";
  return "Pet Owner";
}

function compressImageFileToDataUrl(file: File, maxSize = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      reject(new Error("Please upload a JPG, PNG, or WebP image."));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error("Image file must be smaller than 8 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid or corrupted image file."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Image processing unavailable in this browser."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        resolve(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function UserAvatar({
  src,
  name,
  email,
  size = "md",
}: {
  src?: string | null;
  name?: string | null;
  email?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const sizeClass =
    size === "lg"
      ? "w-16 h-16 text-lg"
      : size === "sm"
      ? "w-8 h-8 text-xs"
      : "w-10 h-10 text-xs";

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name || email || "User profile"}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {getUserInitials(name, email)}
    </div>
  );
}

function buildEditDraftFromUser(u: AdminUserRow): DrawerEditDraft {
  return {
    id: u.id,
    name: u.name || "",
    firstName: u.firstName || "",
    middleName: u.middleName || "",
    lastName: u.lastName || "",
    email: u.email || "",
    countryCode: u.countryCode || "+63",
    phone: u.phone || "",
    profilePicture: u.profilePicture || "",
    role: u.role || "PET_OWNER",
    isVerified: Boolean(u.isVerified),
    isSuspended: Boolean(u.isSuspended),
    suspensionReason: u.suspensionReason || "",
  };
}

export function AdminUsersPage() {
  const { user, refreshUser } = useAuth();
  const { addToast } = useToast();

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [activeTab, setActiveTab] = useState<"USERS" | "KYC">("USERS");

  // KYC queue state
  const [kycList, setKycList] = useState<any[]>([]);
  const [loadingKyc, setLoadingKyc] = useState(false);

  // Slide-Over User Drawer state
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("PROFILE");
  const [drawerDetail, setDrawerDetail] = useState<UserDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [drawerDraft, setDrawerDraft] = useState<DrawerEditDraft | null>(null);
  const [photoUrlInput, setPhotoUrlInput] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingDrawer, setSavingDrawer] = useState(false);
  const drawerFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create User modal state (no Custom Role)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    password: "",
    role: "PET_OWNER" as UserRole,
    countryCode: "+63",
    phone: "",
    profilePicture: "",
  });
  const [creating, setCreating] = useState(false);
  const createFileInputRef = useRef<HTMLInputElement | null>(null);

  // In-app security & confirmation modals (no window.confirm or window.prompt)
  const [passwordModalUser, setPasswordModalUser] = useState<AdminUserRow | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);

  const [suspendModalUser, setSuspendModalUser] = useState<AdminUserRow | null>(null);
  const [suspendReasonInput, setSuspendReasonInput] = useState("");
  const [suspending, setSuspending] = useState(false);

  const [unsuspendModalUser, setUnsuspendModalUser] = useState<AdminUserRow | null>(null);
  const [unsuspending, setUnsuspending] = useState(false);

  const [deleteModalUser, setDeleteModalUser] = useState<AdminUserRow | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const [kycRejectTarget, setKycRejectTarget] = useState<{ id: number; name: string } | null>(null);
  const [kycRejectReason, setKycRejectReason] = useState("Discrepancy in submitted ID document");
  const [submittingKycReject, setSubmittingKycReject] = useState(false);

  const apiFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...((init.headers as Record<string, string>) || {}),
      };
      let token: string | null = null;
      if (user && typeof user.getIdToken === "function") {
        try {
          token = await user.getIdToken();
        } catch {
          token = null;
        }
      }
      if (!token) {
        token = localStorage.getItem("pawshield_token");
      }
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [user]
  );

  const fetchUsers = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setLoadError(null);
      try {
        const data = await apiFetch<AdminUserRow[]>("/api/v1/admin/users");
        setUsers(Array.isArray(data) ? data : []);
      } catch (err: any) {
        const msg = err?.message || "Failed to fetch user directory.";
        setLoadError(msg);
        addToast(msg, "error");
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, addToast]
  );

  const fetchKyc = useCallback(async () => {
    setLoadingKyc(true);
    try {
      const data = await apiFetch<any[]>("/api/sitter-verifications/all");
      setKycList(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load KYC list", err);
    } finally {
      setLoadingKyc(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchUsers();
    fetchKyc();
  }, [fetchUsers, fetchKyc]);

  const loadUserDetail = useCallback(
    async (targetUserId: number, fallbackRow?: AdminUserRow) => {
      setLoadingDetail(true);
      if (fallbackRow) {
        setDrawerDraft(buildEditDraftFromUser(fallbackRow));
        setPhotoUrlInput(
          fallbackRow.profilePicture && !fallbackRow.profilePicture.startsWith("data:")
            ? fallbackRow.profilePicture
            : ""
        );
      }
      try {
        const detail = await apiFetch<UserDetailPayload>(
          `/api/v1/admin/users/${targetUserId}/detail`
        );
        setDrawerDetail(detail);
        setDrawerDraft(buildEditDraftFromUser(detail.user));
        setPhotoUrlInput(
          detail.user.profilePicture && !detail.user.profilePicture.startsWith("data:")
            ? detail.user.profilePicture
            : ""
        );
      } catch (err: any) {
        addToast(err?.message || "Could not load full user profile details.", "error");
      } finally {
        setLoadingDetail(false);
      }
    },
    [apiFetch, addToast]
  );

  const openUserDrawer = (u: AdminUserRow, initialTab: DrawerTab = "PROFILE") => {
    setSelectedUserId(u.id);
    setDrawerTab(initialTab);
    setDrawerDetail(null);
    loadUserDetail(u.id, u);
  };

  const closeUserDrawer = () => {
    setSelectedUserId(null);
    setDrawerDetail(null);
    setDrawerDraft(null);
    setPhotoUrlInput("");
  };

  // ---------- PHOTO HANDLERS (FILE UPLOAD OR URL) ----------

  const handleDrawerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !drawerDraft) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 512);
      setDrawerDraft((prev) => (prev ? { ...prev, profilePicture: dataUrl } : prev));
      setPhotoUrlInput("");
      addToast("Photo loaded. Click Save Changes to update the user's profile.", "info");
    } catch (err: any) {
      addToast(err?.message || "Failed to process image file.", "error");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApplyPhotoUrl = () => {
    if (!drawerDraft) return;
    const trimmed = photoUrlInput.trim();
    if (!trimmed) {
      addToast("Paste an image URL (https://...) first.", "error");
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        addToast("Image URL must start with https:// or http://", "error");
        return;
      }
      setDrawerDraft((prev) => (prev ? { ...prev, profilePicture: trimmed } : prev));
      addToast("Preview updated. Click Save Changes to apply.", "info");
    } catch {
      addToast("Please enter a valid image URL.", "error");
    }
  };

  const handleCreatePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 512);
      setNewUser((prev) => ({ ...prev, profilePicture: dataUrl }));
      addToast("Photo attached to new user account.", "info");
    } catch (err: any) {
      addToast(err?.message || "Failed to process image file.", "error");
    }
  };

  // ---------- MUTATION HANDLERS ----------

  const handleSaveDrawerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerDraft) return;
    setSavingDrawer(true);
    try {
      const res = await apiFetch<{ user: AdminUserRow }>(
        `/api/v1/admin/users/${drawerDraft.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: drawerDraft.name,
            firstName: drawerDraft.firstName,
            middleName: drawerDraft.middleName,
            lastName: drawerDraft.lastName,
            email: drawerDraft.email,
            countryCode: drawerDraft.countryCode,
            phone: drawerDraft.phone,
            profilePicture: drawerDraft.profilePicture,
            role: drawerDraft.role,
            isVerified: drawerDraft.isVerified,
            isSuspended: drawerDraft.isSuspended,
            suspensionReason: drawerDraft.suspensionReason,
          }),
        }
      );

      const updated = res.user;
      setUsers((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setDrawerDetail((prev) => (prev ? { ...prev, user: updated } : prev));
      setDrawerDraft(buildEditDraftFromUser(updated));
      if (user?.email && updated.email.toLowerCase() === user.email.toLowerCase()) {
        refreshUser().catch(() => {});
      }
      addToast(`Saved profile & photo updates for ${updated.name || updated.email}.`, "success");
    } catch (err: any) {
      addToast(err?.message || "Could not update user profile.", "error");
    } finally {
      setSavingDrawer(false);
    }
  };

  const handleDirectRoleChange = async (userId: number, nextRole: UserRole) => {
    try {
      const updated = await apiFetch<AdminUserRow>(`/api/v1/admin/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: updated.role } : u)));
      if (selectedUserId === userId) {
        setDrawerDraft((prev) => (prev ? { ...prev, role: updated.role } : prev));
        setDrawerDetail((prev) => (prev ? { ...prev, user: { ...prev.user, role: updated.role } } : prev));
      }
      addToast(`Role updated to ${roleDisplayLabel(nextRole)}.`, "success");
    } catch (err: any) {
      addToast(err?.message || "Failed to update role.", "error");
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.password || newUser.password.trim().length < 8) {
      addToast("Password must be at least 8 characters.", "error");
      return;
    }
    setCreating(true);
    try {
      const created = await apiFetch<AdminUserRow>("/api/v1/admin/users/manual", {
        method: "POST",
        body: JSON.stringify({
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          password: newUser.password.trim(),
          role: newUser.role,
          countryCode: newUser.countryCode,
          phone: newUser.phone.trim() || undefined,
          profilePicture: newUser.profilePicture || undefined,
        }),
      });
      addToast(`Account created for ${created.email}.`, "success");
      setShowCreateModal(false);
      setNewUser({
        name: "",
        email: "",
        password: "",
        role: "PET_OWNER",
        countryCode: "+63",
        phone: "",
        profilePicture: "",
      });
      fetchUsers(true);
    } catch (err: any) {
      addToast(err?.message || "Failed to create user.", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    if (!newPasswordInput || newPasswordInput.trim().length < 8) {
      addToast("Password must be at least 8 characters.", "error");
      return;
    }
    setResettingPassword(true);
    try {
      await apiFetch(`/api/v1/admin/users/${passwordModalUser.id}/password`, {
        method: "PATCH",
        body: JSON.stringify({ newPassword: newPasswordInput.trim() }),
      });
      addToast(`Password reset saved for ${passwordModalUser.email}.`, "success");
      setPasswordModalUser(null);
      setNewPasswordInput("");
    } catch (err: any) {
      addToast(err?.message || "Could not reset password.", "error");
    } finally {
      setResettingPassword(false);
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendModalUser) return;
    if (!suspendReasonInput.trim()) {
      addToast("Please enter a reason for suspension.", "error");
      return;
    }
    setSuspending(true);
    try {
      await apiFetch(`/api/v1/admin/users/${suspendModalUser.id}/suspend`, {
        method: "PATCH",
        body: JSON.stringify({ reason: suspendReasonInput.trim() }),
      });
      addToast(`Account suspended for ${suspendModalUser.email}.`, "success");
      const targetId = suspendModalUser.id;
      setSuspendModalUser(null);
      setSuspendReasonInput("");
      await fetchUsers(true);
      if (selectedUserId === targetId) {
        loadUserDetail(targetId);
      }
    } catch (err: any) {
      addToast(err?.message || "Could not suspend account.", "error");
    } finally {
      setSuspending(false);
    }
  };

  const handleConfirmUnsuspend = async () => {
    if (!unsuspendModalUser) return;
    setUnsuspending(true);
    try {
      await apiFetch(`/api/v1/admin/users/${unsuspendModalUser.id}/unsuspend`, {
        method: "PATCH",
      });
      addToast(`Suspension lifted for ${unsuspendModalUser.email}.`, "success");
      const targetId = unsuspendModalUser.id;
      setUnsuspendModalUser(null);
      await fetchUsers(true);
      if (selectedUserId === targetId) {
        loadUserDetail(targetId);
      }
    } catch (err: any) {
      addToast(err?.message || "Could not lift suspension.", "error");
    } finally {
      setUnsuspending(false);
    }
  };

  const handlePermanentDeleteUser = async () => {
    if (!deleteModalUser) return;
    setDeletingUser(true);
    try {
      await apiFetch(`/api/v1/admin/users/${deleteModalUser.id}`, {
        method: "DELETE",
      });
      addToast(`Permanently deleted ${deleteModalUser.email}.`, "success");
      const deletedId = deleteModalUser.id;
      setDeleteModalUser(null);
      if (selectedUserId === deletedId) {
        closeUserDrawer();
      }
      fetchUsers(true);
    } catch (err: any) {
      addToast(err?.message || "Could not delete user.", "error");
    } finally {
      setDeletingUser(false);
    }
  };

  const handleKycStatusChange = async (
    verifId: number,
    status: "APPROVED" | "REJECTED",
    notes?: string
  ) => {
    try {
      await apiFetch(`/api/sitter-verifications/${verifId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, adminNotes: notes || "" }),
      });
      addToast(
        `Sitter KYC ${status === "APPROVED" ? "approved" : "rejected"}.`,
        "success"
      );
      fetchKyc();
      fetchUsers(true);
      if (selectedUserId) {
        loadUserDetail(selectedUserId);
      }
    } catch (err: any) {
      addToast(err?.message || "Failed to update KYC status.", "error");
    }
  };

  const handleConfirmKycReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycRejectTarget) return;
    setSubmittingKycReject(true);
    try {
      await handleKycStatusChange(kycRejectTarget.id, "REJECTED", kycRejectReason.trim());
      setKycRejectTarget(null);
    } finally {
      setSubmittingKycReject(false);
    }
  };

  // ---------- DERIVED METRICS & FILTERING ----------

  const metrics = useMemo(() => {
    const total = users.length;
    const owners = users.filter((u) => u.role === "PET_OWNER").length;
    const sitters = users.filter((u) => u.role === "PET_SITTER").length;
    const admins = users.filter((u) => u.role === "ADMIN").length;
    const suspended = users.filter((u) => u.isSuspended).length;
    const pendingKyc = kycList.filter((k) => k.status === "PENDING").length;
    return { total, owners, sitters, admins, suspended, pendingKyc };
  }, [users, kycList]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === "SUSPENDED" && !u.isSuspended) return false;
      if (
        roleFilter !== "ALL" &&
        roleFilter !== "SUSPENDED" &&
        u.role !== roleFilter
      ) {
        return false;
      }
      if (!q) return true;
      const fullPhone = `${u.countryCode || ""} ${u.phone || ""}`.toLowerCase();
      return (
        u.email.toLowerCase().includes(q) ||
        (u.name || "").toLowerCase().includes(q) ||
        (u.firstName || "").toLowerCase().includes(q) ||
        (u.lastName || "").toLowerCase().includes(q) ||
        fullPhone.includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm, roleFilter]);

  const activeUserForDrawer =
    drawerDetail?.user || users.find((u) => u.id === selectedUserId) || null;
  const isDrawerSelf = Boolean(
    activeUserForDrawer &&
      user?.email &&
      activeUserForDrawer.email.toLowerCase() === user.email.toLowerCase()
  );

  return (
    <div className="space-y-6">
      {/* Crisp Daylight Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            User Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect user profiles, photos, verification standing, pets, and bookings — and manage roles or account security.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              fetchUsers(true);
              fetchKyc();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create User
          </button>
        </div>
      </div>

      {/* 4-Metric Flat KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Accounts
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.total}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {metrics.admins} admin{metrics.admins === 1 ? "" : "s"}
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pet Owners
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.owners}
            </span>
            <span className="text-xs text-slate-500">active parents</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pet Sitters
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-700 tabular-nums">
              {metrics.sitters}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {metrics.pendingKyc} pending KYC
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Suspended Accounts
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                metrics.suspended > 0 ? "text-rose-600" : "text-emerald-700"
              }`}
            >
              {metrics.suspended}
            </span>
            <span className="text-xs text-slate-500">
              {metrics.suspended === 0 ? "all in good standing" : "action holds"}
            </span>
          </div>
        </div>
      </div>

      {/* Primary Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("USERS")}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            activeTab === "USERS"
              ? "bg-indigo-600 text-white border-indigo-600"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          User Directory
          <span className="tabular-nums opacity-85">({users.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab("KYC");
            fetchKyc();
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            activeTab === "KYC"
              ? "bg-indigo-600 text-white border-indigo-600"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <FileCheck className="w-3.5 h-3.5" />
          Sitter KYC &amp; Disbursements
          {metrics.pendingKyc > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold tabular-nums">
              {metrics.pendingKyc}
            </span>
          )}
        </button>
      </div>

      {/* Error Recovery Banner */}
      {loadError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchUsers()}
            className="px-3 py-1 bg-white border border-rose-300 text-rose-700 font-semibold rounded-md hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: CLEAN STREAMLINED USER DIRECTORY (NO CUSTOM ROLE COLUMN)   */}
      {/* ================================================================= */}
      {activeTab === "USERS" ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Filter & Search Toolbar */}
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, email, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: "All", count: metrics.total },
                  { id: "PET_OWNER", label: "Pet Owners", count: metrics.owners },
                  { id: "PET_SITTER", label: "Pet Sitters", count: metrics.sitters },
                  { id: "ADMIN", label: "Admins", count: metrics.admins },
                  { id: "SUSPENDED", label: "Suspended", count: metrics.suspended },
                ] as const
              ).map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setRoleFilter(seg.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors tabular-nums ${
                    roleFilter === seg.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {seg.label} ({seg.count})
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <th className="px-5 py-3">User</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  [1, 2, 3, 4].map((n) => (
                    <tr key={n} className="animate-pulse">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-slate-200" />
                          <div className="space-y-1.5">
                            <div className="h-3.5 w-32 bg-slate-200 rounded" />
                            <div className="h-3 w-44 bg-slate-100 rounded" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5"><div className="h-3 w-24 bg-slate-100 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="h-7 w-28 bg-slate-100 rounded-md" /></td>
                      <td className="px-4 py-3.5"><div className="h-3.5 w-16 bg-slate-100 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="h-3 w-20 bg-slate-100 rounded" /></td>
                      <td className="px-5 py-3.5"><div className="h-7 w-28 bg-slate-100 rounded-md ml-auto" /></td>
                    </tr>
                  ))
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-14 text-center space-y-2">
                      <p className="text-sm font-semibold text-slate-800">
                        No accounts match your filter
                      </p>
                      <p className="text-xs text-slate-500">
                        Try clearing your search or switching role filters.
                      </p>
                      {(searchTerm || roleFilter !== "ALL") && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchTerm("");
                            setRoleFilter("ALL");
                          }}
                          className="mt-2 inline-flex items-center px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                        >
                          Clear Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf =
                      Boolean(user?.email) &&
                      u.email.toLowerCase() === (user?.email || "").toLowerCase();
                    const isSelected = selectedUserId === u.id;
                    const formattedPhone = u.phone
                      ? `${u.countryCode || "+63"} ${u.phone}`
                      : "";

                    return (
                      <tr
                        key={u.id}
                        onClick={() => openUserDrawer(u, "PROFILE")}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-indigo-50/70"
                            : u.isSuspended
                            ? "bg-rose-50/30 hover:bg-rose-50/60"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        {/* User Avatar + Name + Email */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              src={u.profilePicture}
                              name={u.name}
                              email={u.email}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900 truncate">
                                  {u.name || "Unnamed Account"}
                                </span>
                                {isSelf && (
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 font-mono truncate">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Contact */}
                        <td className="px-4 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formattedPhone ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              {formattedPhone}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Inline Base Role Selector */}
                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {u.role === "ADMIN" ? (
                              <Shield className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <select
                              value={u.role}
                              aria-label={`Change role for ${u.email}`}
                              onChange={(e) =>
                                handleDirectRoleChange(u.id, e.target.value as UserRole)
                              }
                              className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                            >
                              <option value="PET_OWNER">Pet Owner</option>
                              <option value="PET_SITTER">Pet Sitter</option>
                              <option value="ADMIN">Admin</option>
                            </select>
                          </div>
                        </td>

                        {/* Status & Verification */}
                        <td className="px-4 py-3.5">
                          <div className="space-y-0.5">
                            {u.isSuspended ? (
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                                <Ban className="w-3.5 h-3.5 text-rose-600" />
                                Suspended
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Active
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              {u.isSuspended && u.suspensionReason ? (
                                <span
                                  className="text-rose-600 truncate max-w-[180px]"
                                  title={u.suspensionReason}
                                >
                                  {u.suspensionReason}
                                </span>
                              ) : u.isVerified ? (
                                <>
                                  <BadgeCheck className="w-3 h-3 text-indigo-600" />
                                  <span>Verified</span>
                                </>
                              ) : (
                                <span>Unverified</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Joined Date */}
                        <td className="px-4 py-3.5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateShort(u.createdAt)}
                        </td>

                        {/* Actions */}
                        <td
                          className="px-5 py-3.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserDrawer(u, "PROFILE")}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Inspect &amp; Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordModalUser(u);
                                setNewPasswordInput("");
                              }}
                              title="Reset password"
                              aria-label="Reset password"
                              className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                            >
                              <Key className="w-3.5 h-3.5" />
                            </button>
                            {u.isSuspended ? (
                              <button
                                type="button"
                                onClick={() => setUnsuspendModalUser(u)}
                                title="Lift suspension"
                                aria-label="Lift suspension"
                                className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSuspendModalUser(u);
                                  setSuspendReasonInput("");
                                }}
                                title="Suspend account"
                                aria-label="Suspend account"
                                className="p-1.5 text-slate-500 hover:text-rose-700 bg-white border border-slate-200 hover:border-rose-200 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => setDeleteModalUser(u)}
                                title="Delete account permanently"
                                aria-label="Delete account permanently"
                                className="p-1.5 text-slate-400 hover:text-rose-700 bg-white border border-slate-200 hover:border-rose-200 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* TAB 2: SITTER KYC & DISBURSEMENT APPROVALS                        */
        /* ================================================================= */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Sitter KYC &amp; Disbursement Verification
              </h2>
              <p className="text-xs text-slate-500">
                Review submitted government IDs and payout accounts. Approving locks the sitter&apos;s disbursement details.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchKyc}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Queue
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <th className="px-5 py-3">Sitter Identity</th>
                  <th className="px-4 py-3">Government ID</th>
                  <th className="px-4 py-3">Disbursement Account</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loadingKyc ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                      Loading KYC submissions...
                    </td>
                  </tr>
                ) : kycList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                      No sitter KYC submissions recorded yet.
                    </td>
                  </tr>
                ) : (
                  kycList.map((k) => (
                    <tr key={k.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {k.legal_first_name} {k.legal_last_name}
                        </div>
                        <div className="text-slate-500 font-mono">
                          {k.user_email || k.email}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {k.mobile_number} · {k.city || "PH"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-800">{k.id_type}</div>
                        <div className="font-mono text-slate-500">{k.id_number}</div>
                        {k.id_front_url && (
                          <a
                            href={k.id_front_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline font-semibold mt-0.5"
                          >
                            View ID Document
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                          {k.bank_name || "N/A"}
                        </div>
                        <div className="text-slate-600">{k.bank_account_name}</div>
                        <div className="font-mono text-slate-500">{k.bank_account_number}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        {k.status === "APPROVED" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved &amp; Locked
                          </span>
                        ) : k.status === "REJECTED" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Pending Review
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {k.status !== "APPROVED" && (
                            <button
                              type="button"
                              onClick={() => handleKycStatusChange(k.id, "APPROVED")}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                          )}
                          {k.status !== "REJECTED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setKycRejectTarget({
                                  id: k.id,
                                  name: `${k.legal_first_name || ""} ${k.legal_last_name || ""}`.trim() || k.email,
                                });
                                setKycRejectReason("Discrepancy in submitted ID document");
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SLIDE-OVER USER PROFILE & EDIT DRAWER                             */}
      {/* ================================================================= */}
      {selectedUserId !== null && drawerDraft && activeUserForDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={closeUserDrawer}
          />

          {/* Right Slide-Over Panel */}
          <aside className="relative z-10 w-full max-w-xl bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
              <div className="flex items-center gap-4 min-w-0">
                <UserAvatar
                  src={drawerDraft.profilePicture}
                  name={drawerDraft.name}
                  email={drawerDraft.email}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900 truncate">
                      {drawerDraft.name || "Unnamed Account"}
                    </h2>
                    <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      {roleDisplayLabel(drawerDraft.role)}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                    {drawerDraft.email}
                  </p>
                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-500 tabular-nums">
                    <span>ID #{drawerDraft.id}</span>
                    <span>·</span>
                    <span>Joined {formatDateShort(activeUserForDrawer.createdAt)}</span>
                    <span>·</span>
                    <span
                      className={
                        drawerDraft.isSuspended
                          ? "text-rose-700 font-semibold"
                          : "text-emerald-700 font-semibold"
                      }
                    >
                      {drawerDraft.isSuspended ? "Suspended" : "Active"}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeUserDrawer}
                aria-label="Close user drawer"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Internal Tabs */}
            <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setDrawerTab("PROFILE")}
                className={`pb-3 border-b-2 transition-colors ${
                  drawerTab === "PROFILE"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Profile &amp; Photo
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("VERIFICATION")}
                className={`pb-3 border-b-2 transition-colors ${
                  drawerTab === "VERIFICATION"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Verification &amp; Sitter
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("ACTIVITY")}
                className={`pb-3 border-b-2 transition-colors tabular-nums ${
                  drawerTab === "ACTIVITY"
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Pets &amp; Bookings
                {drawerDetail && (
                  <span className="ml-1.5 text-slate-400">
                    ({drawerDetail.stats.petsCount + drawerDetail.stats.bookingsCount})
                  </span>
                )}
              </button>
            </div>

            {/* Drawer Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* TAB A: PROFILE & PHOTO EDITOR */}
              {drawerTab === "PROFILE" && (
                <form id="drawer-user-edit-form" onSubmit={handleSaveDrawerProfile} className="space-y-5">
                  {/* Profile Picture Section (Upload File OR Paste URL OR Remove) */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <Camera className="w-4 h-4 text-indigo-600" />
                        Profile Picture
                      </div>
                      {drawerDraft.profilePicture && (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerDraft((prev) => (prev ? { ...prev, profilePicture: "" } : prev));
                            setPhotoUrlInput("");
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:underline"
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <input
                        ref={drawerFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleDrawerFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto}
                        onClick={() => drawerFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0"
                      >
                        {uploadingPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        Upload Image File
                      </button>

                      <div className="flex items-center gap-1.5 w-full">
                        <div className="relative flex-1">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="url"
                            value={photoUrlInput}
                            onChange={(e) => setPhotoUrlInput(e.target.value)}
                            placeholder="Or paste image URL (https://...)"
                            className="w-full pl-8 pr-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyPhotoUrl}
                          className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg shrink-0"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Identity Fields */}
                  <div className="space-y-3">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Identity &amp; Contact
                    </h3>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={drawerDraft.name}
                        onChange={(e) =>
                          setDrawerDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                        }
                        placeholder="Full display name"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          First Name
                        </label>
                        <input
                          type="text"
                          value={drawerDraft.firstName}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, firstName: e.target.value } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Middle Name
                        </label>
                        <input
                          type="text"
                          value={drawerDraft.middleName}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, middleName: e.target.value } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Last Name
                        </label>
                        <input
                          type="text"
                          value={drawerDraft.lastName}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, lastName: e.target.value } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={drawerDraft.email}
                          onChange={(e) =>
                            setDrawerDraft((prev) => (prev ? { ...prev, email: e.target.value } : prev))
                          }
                          className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2.5">
                      <div className="col-span-4">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Code
                        </label>
                        <select
                          value={drawerDraft.countryCode}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, countryCode: e.target.value } : prev
                            )
                          }
                          className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {COUNTRY_CODES.map((cc) => (
                            <option key={cc} value={cc}>
                              {cc}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-8">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          value={drawerDraft.phone}
                          onChange={(e) =>
                            setDrawerDraft((prev) => (prev ? { ...prev, phone: e.target.value } : prev))
                          }
                          placeholder="917 123 4567"
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Role & Account Standing */}
                  <div className="space-y-3 pt-4 border-t border-slate-200">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Role &amp; Account Standing
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Account Role
                        </label>
                        <select
                          value={drawerDraft.role}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, role: e.target.value as UserRole } : prev
                            )
                          }
                          className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="PET_OWNER">Pet Owner</option>
                          <option value="PET_SITTER">Pet Sitter</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                      </div>
                      <div className="flex flex-col justify-end">
                        <label className="flex items-center gap-2.5 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={drawerDraft.isVerified}
                            onChange={(e) =>
                              setDrawerDraft((prev) =>
                                prev ? { ...prev, isVerified: e.target.checked } : prev
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="text-xs font-semibold text-slate-800">
                            Account Verified
                          </span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2.5 px-3 py-2.5 border border-slate-200 rounded-lg bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={drawerDraft.isSuspended}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, isSuspended: e.target.checked } : prev
                            )
                          }
                          className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                        />
                        <span className="text-xs font-semibold text-slate-800">
                          Account Suspended (Restricts Access)
                        </span>
                      </label>
                      {drawerDraft.isSuspended && (
                        <textarea
                          rows={2}
                          value={drawerDraft.suspensionReason}
                          onChange={(e) =>
                            setDrawerDraft((prev) =>
                              prev ? { ...prev, suspensionReason: e.target.value } : prev
                            )
                          }
                          placeholder="Reason shown to the user..."
                          className="w-full px-3 py-2 text-xs border border-rose-300 bg-rose-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                      )}
                    </div>
                  </div>

                  {/* Quick Account Security Controls */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-200">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Security Actions
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordModalUser(activeUserForDrawer);
                          setNewPasswordInput("");
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        <Key className="w-3.5 h-3.5" />
                        Reset Password
                      </button>
                      {!isDrawerSelf && (
                        <button
                          type="button"
                          onClick={() => setDeleteModalUser(activeUserForDrawer)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Account
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              )}

              {/* TAB B: VERIFICATION & SITTER PROFILE */}
              {drawerTab === "VERIFICATION" && (
                <div className="space-y-5">
                  {loadingDetail ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      Loading verification &amp; sitter records...
                    </div>
                  ) : (
                    <>
                      {/* KYC Verification Card */}
                      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Identity &amp; KYC Verification
                          </h3>
                          {drawerDetail?.kycSubmission ? (
                            <span
                              className={`text-xs font-bold ${
                                drawerDetail.kycSubmission.status === "APPROVED"
                                  ? "text-emerald-700"
                                  : drawerDetail.kycSubmission.status === "REJECTED"
                                  ? "text-rose-700"
                                  : "text-amber-700"
                              }`}
                            >
                              {drawerDetail.kycSubmission.status}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">No KYC submitted</span>
                          )}
                        </div>

                        {drawerDetail?.kycSubmission ? (
                          <div className="space-y-3 text-xs">
                            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
                              <div>
                                <div className="text-[11px] text-slate-500">Legal Name</div>
                                <div className="font-semibold text-slate-900">
                                  {drawerDetail.kycSubmission.legalName || "—"}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">Location</div>
                                <div className="font-semibold text-slate-900">
                                  {[drawerDetail.kycSubmission.city, drawerDetail.kycSubmission.province]
                                    .filter(Boolean)
                                    .join(", ") || "—"}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">Government ID</div>
                                <div className="font-semibold text-slate-900">
                                  {drawerDetail.kycSubmission.idType}
                                </div>
                                <div className="font-mono text-slate-600">
                                  {drawerDetail.kycSubmission.idNumber}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">Disbursement Bank</div>
                                <div className="font-semibold text-slate-900">
                                  {drawerDetail.kycSubmission.bankName || "—"}
                                </div>
                                <div className="font-mono text-slate-600">
                                  {drawerDetail.kycSubmission.bankAccountNumber || "—"}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {drawerDetail.kycSubmission.idFrontUrl && (
                                <a
                                  href={drawerDetail.kycSubmission.idFrontUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                                >
                                  ID Front <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {drawerDetail.kycSubmission.selfieWithIdUrl && (
                                <a
                                  href={drawerDetail.kycSubmission.selfieWithIdUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                                >
                                  Selfie w/ ID <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {drawerDetail.kycSubmission.status !== "APPROVED" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleKycStatusChange(drawerDetail.kycSubmission!.id, "APPROVED")
                                  }
                                  className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve KYC
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            This user has not submitted a sitter KYC verification package.
                          </p>
                        )}
                      </div>

                      {/* Sitter Profile Summary Card */}
                      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Sitter Caregiver Profile
                          </h3>
                          {drawerDetail?.sitterProfile && (
                            <span className="text-xs font-semibold text-indigo-700">
                              Tier: {drawerDetail.sitterProfile.sitterTier}
                            </span>
                          )}
                        </div>

                        {drawerDetail?.sitterProfile ? (
                          <div className="space-y-3 text-xs">
                            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-lg border border-slate-100 tabular-nums">
                              <div>
                                <div className="text-[11px] text-slate-500">Rating</div>
                                <div className="font-bold text-slate-900 flex items-center justify-center gap-1 mt-0.5">
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                                  {drawerDetail.sitterProfile.rating ?? "New"}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">Service Radius</div>
                                <div className="font-bold text-slate-900 mt-0.5">
                                  {drawerDetail.sitterProfile.serviceRadiusMiles} mi
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">Max Pets</div>
                                <div className="font-bold text-slate-900 mt-0.5">
                                  {drawerDetail.sitterProfile.maxPetsPerBooking}
                                </div>
                              </div>
                            </div>
                            {drawerDetail.sitterProfile.bio && (
                              <div>
                                <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                                  Bio
                                </div>
                                <p className="text-slate-700 leading-relaxed">
                                  {drawerDetail.sitterProfile.bio}
                                </p>
                              </div>
                            )}
                            {drawerDetail.sitterProfile.experienceDetails && (
                              <div>
                                <div className="text-[11px] font-semibold text-slate-500 mb-0.5">
                                  Experience
                                </div>
                                <p className="text-slate-700 leading-relaxed">
                                  {drawerDetail.sitterProfile.experienceDetails}
                                </p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            No caregiver sitter profile associated with this account.
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB C: PETS & BOOKING HISTORY */}
              {drawerTab === "ACTIVITY" && (
                <div className="space-y-6">
                  {loadingDetail ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      Loading registered pets &amp; bookings...
                    </div>
                  ) : (
                    <>
                      {/* Registered Pets */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                            <PawPrint className="w-3.5 h-3.5 text-indigo-600" />
                            Registered Pets ({drawerDetail?.pets.length ?? 0})
                          </h3>
                        </div>

                        {!drawerDetail || drawerDetail.pets.length === 0 ? (
                          <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                            No pets registered under this account yet.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                            {drawerDetail.pets.map((pet) => (
                              <div key={pet.id} className="p-3.5 flex items-center gap-3 bg-white">
                                <UserAvatar
                                  src={pet.photoUrl}
                                  name={pet.name}
                                  size="md"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-semibold text-slate-900 truncate">
                                    {pet.name}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {[
                                      pet.type,
                                      pet.breed,
                                      pet.age !== null ? `${pet.age} yr${pet.age === 1 ? "" : "s"}` : null,
                                      pet.weight !== null ? `${pet.weight} kg` : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Recent Bookings */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                            Recent Bookings ({drawerDetail?.bookings.length ?? 0})
                          </h3>
                          {drawerDetail && (
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {drawerDetail.stats.completedBookingsCount} completed
                            </span>
                          )}
                        </div>

                        {!drawerDetail || drawerDetail.bookings.length === 0 ? (
                          <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                            No booking history found for this account.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                            {drawerDetail.bookings.map((b) => (
                              <div key={b.id} className="p-3.5 bg-white space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 tabular-nums">
                                    Booking #{b.id} ·{" "}
                                    <span className="text-slate-600 font-medium">
                                      as {b.roleInBooking === "SITTER" ? "Sitter" : "Owner"}
                                    </span>
                                  </span>
                                  <span className="font-bold text-slate-900 tabular-nums">
                                    {formatPhpFromCents(b.totalAmountCents)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                  <span>
                                    With <strong className="text-slate-700">{b.counterpartName}</strong> ·{" "}
                                    {formatDateShort(b.startTime)} – {formatDateShort(b.endTime)}
                                  </span>
                                  <span
                                    className={`font-semibold ${
                                      b.status === "COMPLETED"
                                        ? "text-emerald-700"
                                        : b.status === "CANCELLED"
                                        ? "text-rose-700"
                                        : "text-indigo-700"
                                    }`}
                                  >
                                    {b.status}
                                  </span>
                                </div>
                                {b.locationAddress && (
                                  <div className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    {b.locationAddress}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Sticky Drawer Footer (Visible on Profile tab) */}
            {drawerTab === "PROFILE" && (
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={closeUserDrawer}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  form="drawer-user-edit-form"
                  disabled={savingDrawer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {savingDrawer ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      Save Changes
                    </>
                  )}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ================================================================= */}
      {/* CREATE USER MODAL (NO CUSTOM ROLE, OPTIONAL PHOTO UPLOAD/URL)     */}
      {/* ================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Create User Account</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provision a new Pet Owner, Pet Sitter, or Admin account directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4">
              {/* Optional Avatar Preview & Upload */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <UserAvatar
                  src={newUser.profilePicture}
                  name={newUser.name}
                  email={newUser.email}
                  size="md"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      ref={createFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCreatePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => createFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      <Upload className="w-3 h-3 text-indigo-600" />
                      Upload Photo
                    </button>
                    {newUser.profilePicture && (
                      <button
                        type="button"
                        onClick={() => setNewUser((prev) => ({ ...prev, profilePicture: "" }))}
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    value={newUser.profilePicture.startsWith("data:") ? "" : newUser.profilePicture}
                    onChange={(e) => setNewUser((prev) => ({ ...prev, profilePicture: e.target.value }))}
                    placeholder="Or paste photo URL (optional)"
                    className="w-full px-2.5 py-1 text-[11px] bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  required
                  type="text"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  placeholder="e.g., Maria Santos"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  required
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="maria@example.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">Password *</label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewUser({ ...newUser, password: generateStrongPassword(12) })
                    }
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Generate Strong Password
                  </button>
                </div>
                <input
                  required
                  minLength={8}
                  type="text"
                  autoComplete="new-password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code</label>
                  <select
                    value={newUser.countryCode}
                    onChange={(e) => setNewUser({ ...newUser, countryCode: e.target.value })}
                    className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    {COUNTRY_CODES.map((cc) => (
                      <option key={cc} value={cc}>
                        {cc}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-8">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={newUser.phone}
                    onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                    placeholder="917 123 4567"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Role
                </label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                  className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value="PET_OWNER">Pet Owner</option>
                  <option value="PET_SITTER">Pet Sitter</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg"
                >
                  {creating ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* RESET PASSWORD MODAL                                              */}
      {/* ================================================================= */}
      {passwordModalUser && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Reset Password</h2>
                  <p className="text-xs text-slate-500 font-mono">{passwordModalUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdminResetPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">New Password *</label>
                  <button
                    type="button"
                    onClick={() => setNewPasswordInput(generateStrongPassword(12))}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Generate Strong Password
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    minLength={8}
                    type="text"
                    autoComplete="new-password"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPasswordModalUser(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg"
                >
                  {resettingPassword ? "Saving..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUSPEND ACCOUNT MODAL                                             */}
      {/* ================================================================= */}
      {suspendModalUser && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Suspend Account</h2>
                  <p className="text-xs text-slate-500 font-mono">{suspendModalUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSuspendModalUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmSuspend} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Suspension Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  value={suspendReasonInput}
                  onChange={(e) => setSuspendReasonInput(e.target.value)}
                  placeholder="Enter reason displayed to this user..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSuspendModalUser(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={suspending}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg"
                >
                  {suspending ? "Suspending..." : "Confirm Suspension"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* UNSUSPEND CONFIRMATION MODAL (REPLACES window.confirm)            */}
      {/* ================================================================= */}
      {unsuspendModalUser && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full border border-slate-200 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Lift Account Suspension?</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Restore full active access for{" "}
              <strong className="text-slate-900">
                {unsuspendModalUser.name || unsuspendModalUser.email}
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setUnsuspendModalUser(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unsuspending}
                onClick={handleConfirmUnsuspend}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
              >
                {unsuspending ? "Restoring..." : "Restore Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* KYC REJECTION REASON MODAL (REPLACES window.prompt)               */}
      {/* ================================================================= */}
      {kycRejectTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Reject Sitter KYC</h2>
            <p className="text-xs text-slate-600">
              Provide a clear reason for rejecting{" "}
              <strong className="text-slate-900">{kycRejectTarget.name}</strong>&apos;s verification submission.
            </p>
            <form onSubmit={handleConfirmKycReject} className="space-y-4">
              <textarea
                required
                rows={3}
                value={kycRejectReason}
                onChange={(e) => setKycRejectReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setKycRejectTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingKycReject}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg"
                >
                  {submittingKycReject ? "Submitting..." : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PERMANENT DELETE ACCOUNT MODAL                                    */}
      {/* ================================================================= */}
      {deleteModalUser && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-rose-200 shadow-xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Permanently Delete Account</h2>
                <p className="text-xs text-slate-500 font-mono">{deleteModalUser.email}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This action permanently deletes{" "}
              <strong className="text-slate-900">
                {deleteModalUser.name || deleteModalUser.email}
              </strong>{" "}
              and associated records from the database. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDeleteModalUser(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={handlePermanentDeleteUser}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg"
              >
                {deletingUser ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
