import React, { useState, useEffect, useRef } from 'react';
import {
  Folder,
  FileText,
  FileCode2,
  FileSpreadsheet,
  Image as ImageIcon,
  File as FileIcon,
  Search,
  RefreshCw,
  FolderPlus,
  UploadCloud,
  ExternalLink,
  Trash2,
  Edit3,
  Download,
  ChevronRight,
  HardDrive,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Clock,
  Eye,
  X,
  Database,
  Layers
} from 'lucide-react';
import { Question } from '../types';
import {
  initDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  getDriveAccessToken,
  getDriveCurrentUser,
  getDriveAbout,
  listDriveFiles,
  createDriveFolder,
  ensureAstraFolder,
  uploadFileToDrive,
  downloadDriveFileText,
  downloadDriveFileBlob,
  renameDriveFile,
  trashDriveFile,
  deleteDriveFilePermanently,
  findDriveFileByName,
  listDriveActivity,
  formatDriveBytes,
  DriveFileItem,
  DriveAboutInfo,
  DriveActivityItem,
  DriveAuthError,
  FOLDER_MIME_TYPE
} from '../services/googleDrive';
import { parseMoodleXML, exportQuestionsToMoodleXML } from '../utils/moodleParser';
import { GoogleSignInButton } from './GoogleSignInButton';
import { DriveConfirmModal, DriveConfirmState } from './DriveConfirmModal';

interface GoogleDriveWorkspaceProps {
  questionBank: Record<string, Question[]>;
  onImportQuestionsToTopic: (topicName: string, questions: Question[]) => void;
  onRestoreQuestionBank: (bank: Record<string, Question[]>, mode: 'merge' | 'replace') => void;
}

interface BreadcrumbNode {
  id: string;
  name: string;
}

export const GoogleDriveWorkspace: React.FC<GoogleDriveWorkspaceProps> = ({
  questionBank,
  onImportQuestionsToTopic,
  onRestoreQuestionBank
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(!getDriveAccessToken());
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [userEmail, setUserEmail] = useState<string>(getDriveCurrentUser()?.email || '');
  const [aboutInfo, setAboutInfo] = useState<DriveAboutInfo | null>(null);

  // Browser state
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([{ id: 'root', name: 'My Drive' }]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [activities, setActivities] = useState<DriveActivityItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mimeFilter, setMimeFilter] = useState<'all' | 'folders' | 'banks' | 'docs' | 'sheets' | 'images'>('all');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Create folder inline state
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Rename inline modal state
  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Backup modal state
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [backupFormat, setBackupFormat] = useState<'json' | 'xml'>('json');
  const [backupFileName, setBackupFileName] = useState(`ASTRA_QuestionBank_${new Date().toISOString().slice(0, 10)}`);

  // Preview modal state
  const [previewItem, setPreviewItem] = useState<{ file: DriveFileItem; content: string } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Destructive/Mutating operation confirmation state
  const [confirmState, setConfirmState] = useState<DriveConfirmState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    variant: 'warning',
    onConfirm: () => {}
  });

  const fileUploadInputRef = useRef<HTMLInputElement>(null);
  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        setNeedsAuth(false);
        setUserEmail(user.email || '');
      },
      () => {
        setNeedsAuth(true);
        setAboutInfo(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const loadDriveData = async (folderId = currentFolder.id, search = searchQuery, filter = mimeFilter) => {
    if (!getDriveAccessToken()) {
      setNeedsAuth(true);
      return;
    }
    setLoadingFiles(true);
    try {
      const [fileRes, aboutRes, activityRes] = await Promise.all([
        listDriveFiles({ folderId, searchQuery: search, mimeFilter: filter }),
        aboutInfo ? Promise.resolve(aboutInfo) : getDriveAbout().catch(() => null),
        listDriveActivity(8)
      ]);
      setFiles(fileRes.files || []);
      if (aboutRes) setAboutInfo(aboutRes);
      setActivities(activityRes);
      setNeedsAuth(false);
    } catch (err: any) {
      if (err instanceof DriveAuthError) {
        setNeedsAuth(true);
      }
      setStatusBanner({ type: 'error', message: err?.message || 'Unable to load Google Drive files.' });
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (!needsAuth && getDriveAccessToken()) {
      loadDriveData(currentFolder.id, searchQuery, mimeFilter);
    }
  }, [needsAuth, currentFolder.id, mimeFilter]);

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setStatusBanner(null);
    try {
      const res = await signInWithGoogleDrive();
      setUserEmail(res.user.email || '');
      setNeedsAuth(false);
      setStatusBanner({ type: 'success', message: `Connected to Google Drive as ${res.user.email || 'Google Account'}.` });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: err?.message || 'Google sign-in was cancelled or blocked.'
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleDrive();
    setFiles([]);
    setAboutInfo(null);
    setActivities([]);
    setNeedsAuth(true);
    setStatusBanner({ type: 'info', message: 'Disconnected from Google Drive.' });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadDriveData(currentFolder.id, searchQuery, mimeFilter);
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setLoadingFiles(true);
    try {
      const created = await createDriveFolder(newFolderName.trim(), currentFolder.id);
      setNewFolderName('');
      setIsCreatingFolder(false);
      setStatusBanner({ type: 'success', message: `Created folder "${created.name}" in Google Drive.` });
      await loadDriveData();
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to create folder.' });
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleOpenAstraFolder = async () => {
    setLoadingFiles(true);
    try {
      const folder = await ensureAstraFolder();
      setSearchQuery('');
      setBreadcrumbs([
        { id: 'root', name: 'My Drive' },
        { id: folder.id, name: folder.name }
      ]);
      setStatusBanner({ type: 'success', message: `Opened "${folder.name}" workspace folder.` });
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to open ASTRA.EDU folder.' });
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleUploadLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const existing = await findDriveFileByName(file.name, currentFolder.id);
      if (existing) {
        setConfirmState({
          isOpen: true,
          title: 'Overwrite Existing Drive File?',
          description: `A file named "${file.name}" already exists in "${currentFolder.name}". Uploading will overwrite its contents in Google Drive.`,
          items: [file.name],
          confirmLabel: 'Overwrite File',
          variant: 'warning',
          onConfirm: async () => {
            setConfirmState((prev) => ({ ...prev, isProcessing: true }));
            try {
              await uploadFileToDrive({
                name: file.name,
                content: file,
                mimeType: file.type || 'application/octet-stream',
                existingFileId: existing.id
              });
              setStatusBanner({ type: 'success', message: `Updated "${file.name}" in Google Drive.` });
              await loadDriveData();
            } catch (err: any) {
              if (err instanceof DriveAuthError) setNeedsAuth(true);
              setStatusBanner({ type: 'error', message: err?.message || 'Upload failed.' });
            } finally {
              setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
            }
          }
        });
        return;
      }

      setLoadingFiles(true);
      await uploadFileToDrive({
        name: file.name,
        content: file,
        mimeType: file.type || 'application/octet-stream',
        parentId: currentFolder.id
      });
      setStatusBanner({ type: 'success', message: `Uploaded "${file.name}" to "${currentFolder.name}".` });
      await loadDriveData();
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to upload file.' });
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleBackupQuestionBank = async () => {
    const topicsCount = Object.keys(questionBank).length;
    if (topicsCount === 0) {
      setStatusBanner({ type: 'error', message: 'Your Question Bank is empty. Add questions before backing up.' });
      return;
    }

    const ext = backupFormat === 'xml' ? '.xml' : '.json';
    const rawName = backupFileName.trim() || `ASTRA_QuestionBank_${new Date().toISOString().slice(0, 10)}`;
    const finalName = rawName.toLowerCase().endsWith(ext) ? rawName : `${rawName}${ext}`;
    const content =
      backupFormat === 'xml'
        ? exportQuestionsToMoodleXML(questionBank)
        : JSON.stringify({ exportedAt: new Date().toISOString(), app: 'ASTRA.EDU', questionBank }, null, 2);
    const mimeType = backupFormat === 'xml' ? 'application/xml' : 'application/json';

    try {
      const targetFolder = currentFolder.id === 'root' ? await ensureAstraFolder() : currentFolder;
      const existing = await findDriveFileByName(finalName, targetFolder.id);

      const performUpload = async (existingId?: string) => {
        await uploadFileToDrive({
          name: finalName,
          content,
          mimeType,
          parentId: targetFolder.id,
          existingFileId: existingId
        });
        setIsBackupModalOpen(false);
        setStatusBanner({
          type: 'success',
          message: `${existingId ? 'Updated' : 'Saved'} Question Bank backup "${finalName}" in "${targetFolder.name}".`
        });
        await loadDriveData();
      };

      if (existing) {
        setConfirmState({
          isOpen: true,
          title: 'Overwrite Question Bank Backup?',
          description: `A backup named "${finalName}" already exists in "${targetFolder.name}". Confirm to replace it with your current Question Bank.`,
          items: [finalName],
          confirmLabel: 'Overwrite Backup',
          variant: 'warning',
          onConfirm: async () => {
            setConfirmState((prev) => ({ ...prev, isProcessing: true }));
            try {
              await performUpload(existing.id);
            } catch (err: any) {
              setStatusBanner({ type: 'error', message: err?.message || 'Backup failed.' });
            } finally {
              setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
            }
          }
        });
      } else {
        setLoadingFiles(true);
        await performUpload();
      }
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to back up Question Bank.' });
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleImportFromDriveFile = async (file: DriveFileItem) => {
    setLoadingFiles(true);
    try {
      const text = await downloadDriveFileText(file.id, file.mimeType);
      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith('.xml') || file.mimeType.includes('xml')) {
        const questions = parseMoodleXML(text);
        if (questions.length > 0) {
          const topicName = file.name.replace(/\.xml$/i, '').trim() || 'Drive Imported Bank';
          onImportQuestionsToTopic(topicName, questions);
          setStatusBanner({
            type: 'success',
            message: `Imported ${questions.length} question(s) from "${file.name}" into topic "${topicName}".`
          });
        } else {
          setStatusBanner({
            type: 'error',
            message: `No valid Moodle XML <question> items found in "${file.name}".`
          });
        }
      } else if (lowerName.endsWith('.json') || file.mimeType.includes('json')) {
        const parsed = JSON.parse(text);
        const bankData: Record<string, Question[]> = parsed?.questionBank || parsed;
        if (!bankData || typeof bankData !== 'object' || Array.isArray(bankData)) {
          throw new Error('JSON file is not a valid ASTRA.EDU Question Bank structure.');
        }
        onRestoreQuestionBank(bankData, 'merge');
        const totalTopics = Object.keys(bankData).length;
        setStatusBanner({
          type: 'success',
          message: `Merged ${totalTopics} topic(s) from "${file.name}" into your Question Bank.`
        });
      }
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || `Failed to import "${file.name}".` });
    } finally {
      setLoadingFiles(false);
    }
  };

  const handlePreviewFile = async (file: DriveFileItem) => {
    setLoadingPreview(true);
    try {
      const text = await downloadDriveFileText(file.id, file.mimeType);
      setPreviewItem({ file, content: text.slice(0, 15000) });
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || `Cannot preview "${file.name}".` });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDownloadFile = async (file: DriveFileItem) => {
    try {
      const blob = await downloadDriveFileBlob(file.id, file.mimeType);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusBanner({ type: 'error', message: err?.message || 'Download failed.' });
    }
  };

  const handleRequestRename = (file: DriveFileItem) => {
    setRenameTarget(file);
    setRenameValue(file.name);
  };

  const handleSubmitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim() || renameValue.trim() === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    const targetFile = renameTarget;
    const nextName = renameValue.trim();
    setRenameTarget(null);

    setConfirmState({
      isOpen: true,
      title: 'Rename Google Drive Item?',
      description: `Are you sure you want to rename "${targetFile.name}" to "${nextName}" in Google Drive?`,
      items: [`${targetFile.name} → ${nextName}`],
      confirmLabel: 'Confirm Rename',
      variant: 'info',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isProcessing: true }));
        try {
          await renameDriveFile(targetFile.id, nextName);
          setStatusBanner({ type: 'success', message: `Renamed "${targetFile.name}" to "${nextName}".` });
          await loadDriveData();
        } catch (err: any) {
          if (err instanceof DriveAuthError) setNeedsAuth(true);
          setStatusBanner({ type: 'error', message: err?.message || 'Failed to rename item.' });
        } finally {
          setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
        }
      }
    });
  };

  const handleRequestTrash = (file: DriveFileItem) => {
    setConfirmState({
      isOpen: true,
      title: 'Move File to Google Drive Trash?',
      description: `Are you sure you want to move "${file.name}" to your Google Drive Trash? You can restore it from Drive Trash within 30 days.`,
      items: [file.name],
      confirmLabel: 'Move to Trash',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isProcessing: true }));
        try {
          await trashDriveFile(file.id);
          setStatusBanner({ type: 'success', message: `Moved "${file.name}" to Google Drive Trash.` });
          await loadDriveData();
        } catch (err: any) {
          if (err instanceof DriveAuthError) setNeedsAuth(true);
          setStatusBanner({ type: 'error', message: err?.message || 'Failed to move item to Trash.' });
        } finally {
          setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
        }
      }
    });
  };

  const handleRequestPermanentDelete = (file: DriveFileItem) => {
    setConfirmState({
      isOpen: true,
      title: 'Permanently Delete from Google Drive?',
      description: `Are you sure you want to permanently delete "${file.name}"? This bypasses Trash and cannot be undone.`,
      items: [file.name],
      confirmLabel: 'Delete Permanently',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isProcessing: true }));
        try {
          await deleteDriveFilePermanently(file.id);
          setStatusBanner({ type: 'success', message: `Permanently deleted "${file.name}".` });
          await loadDriveData();
        } catch (err: any) {
          if (err instanceof DriveAuthError) setNeedsAuth(true);
          setStatusBanner({ type: 'error', message: err?.message || 'Failed to delete item.' });
        } finally {
          setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
        }
      }
    });
  };

  const renderFileIcon = (file: DriveFileItem) => {
    if (file.mimeType === FOLDER_MIME_TYPE) {
      return <Folder className="w-5 h-5 text-amber-500 fill-amber-100 shrink-0" />;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xml') || lower.endsWith('.json') || file.mimeType.includes('xml') || file.mimeType.includes('json')) {
      return <FileCode2 className="w-5 h-5 text-indigo-600 shrink-0" />;
    }
    if (file.mimeType.includes('spreadsheet') || lower.endsWith('.csv') || lower.endsWith('.xlsx')) {
      return <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />;
    }
    if (file.mimeType.includes('image/')) {
      return <ImageIcon className="w-5 h-5 text-sky-600 shrink-0" />;
    }
    if (file.mimeType.includes('pdf') || file.mimeType.includes('document')) {
      return <FileText className="w-5 h-5 text-rose-600 shrink-0" />;
    }
    return <FileIcon className="w-5 h-5 text-slate-500 shrink-0" />;
  };

  const isImportableBankFile = (file: DriveFileItem) => {
    const lower = file.name.toLowerCase();
    return (
      lower.endsWith('.xml') ||
      lower.endsWith('.json') ||
      file.mimeType.includes('xml') ||
      file.mimeType.includes('json')
    );
  };

  const isPreviewableTextFile = (file: DriveFileItem) => {
    const lower = file.name.toLowerCase();
    return (
      file.mimeType === 'application/vnd.google-apps.document' ||
      file.mimeType === 'application/vnd.google-apps.spreadsheet' ||
      file.mimeType.startsWith('text/') ||
      lower.endsWith('.xml') ||
      lower.endsWith('.json') ||
      lower.endsWith('.csv') ||
      lower.endsWith('.txt')
    );
  };

  const usageBytes = Number(aboutInfo?.storageQuota?.usage || 0);
  const limitBytes = Number(aboutInfo?.storageQuota?.limit || 0);
  const usagePercent = limitBytes > 0 ? Math.min(100, Math.round((usageBytes / limitBytes) * 100)) : 0;

  return (
    <div className="mt-8 space-y-6">
      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-md border flex items-center justify-between gap-3 text-xs font-mono ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : statusBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-semibold">{statusBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-1 hover:bg-black/5 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Auth Gate vs Connected Workspace */}
      {needsAuth ? (
        <div className="bg-white rounded-md border border-slate-200 shadow-xs p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-6">
          <div className="w-14 h-14 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center mx-auto">
            <HardDrive className="w-7 h-7 text-blue-600" />
          </div>
          <div className="space-y-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
              Google Drive Integration
            </span>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Connect Your Google Drive
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Sign in with Google to browse your Drive folders, import Moodle XML question banks directly into ASTRA.EDU, back up your topic banks, and archive cadet assessment results &amp; PDF transcripts.
            </p>
          </div>

          <div className="flex justify-center pt-2">
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 text-left">
            <div className="p-3 bg-slate-50 rounded border border-slate-200">
              <FileCode2 className="w-4 h-4 text-indigo-600 mb-1.5" />
              <div className="text-xs font-bold text-slate-800">Import Question Banks</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Pull Moodle XML &amp; JSON question files straight from Drive.</p>
            </div>
            <div className="p-3 bg-slate-50 rounded border border-slate-200">
              <Database className="w-4 h-4 text-emerald-600 mb-1.5" />
              <div className="text-xs font-bold text-slate-800">Cloud Bank Backups</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Save and restore your instructor question bank in one click.</p>
            </div>
            <div className="p-3 bg-slate-50 rounded border border-slate-200">
              <FileSpreadsheet className="w-4 h-4 text-blue-600 mb-1.5" />
              <div className="text-xs font-bold text-slate-800">Results &amp; Transcripts</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Export cohort results and PDF transcripts into Drive folders.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Drive Explorer (9 cols) */}
          <div className="lg:col-span-9 space-y-4">
            {/* Account & Quota Bar */}
            <div className="bg-white rounded-md p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {aboutInfo?.user?.displayName || 'Connected Google Drive'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase">
                      Connected
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500">
                    {aboutInfo?.user?.emailAddress || userEmail}
                    {limitBytes > 0 && (
                      <span className="ml-2 text-slate-400">
                        • {formatDriveBytes(aboutInfo?.storageQuota?.usage)} / {formatDriveBytes(aboutInfo?.storageQuota?.limit)} ({usagePercent}%)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenAstraFolder}
                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Folder className="w-3.5 h-3.5" />
                  <span>ASTRA Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBackupModalOpen(true)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Backup Question Bank</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {/* File Manager Card */}
            <div className="bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden">
              {/* Toolbar */}
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Breadcrumbs */}
                  <div className="flex items-center flex-wrap gap-1 text-xs font-mono">
                    {breadcrumbs.map((node, idx) => (
                      <React.Fragment key={node.id}>
                        {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                        <button
                          type="button"
                          onClick={() => handleBreadcrumbClick(idx)}
                          className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                            idx === breadcrumbs.length - 1
                              ? 'bg-blue-100 text-blue-900 font-bold'
                              : 'text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {node.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>

                  {/* Folder / Upload / Refresh Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCreatingFolder(true)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-amber-600" />
                      <span>New Folder</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileUploadInputRef.current?.click()}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Upload File</span>
                    </button>
                    <input
                      ref={fileUploadInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleUploadLocalFile}
                    />

                    <button
                      type="button"
                      onClick={() => loadDriveData()}
                      className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded cursor-pointer"
                      title="Refresh Google Drive files"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingFiles ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Search & Type Filter */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <form onSubmit={handleSearchSubmit} className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search files across your Google Drive..."
                      className="w-full pl-9 pr-20 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-mono font-bold uppercase cursor-pointer"
                    >
                      Search
                    </button>
                  </form>

                  <select
                    value={mimeFilter}
                    onChange={(e) => setMimeFilter(e.target.value as any)}
                    className="text-xs font-mono bg-white border border-slate-300 rounded px-3 py-1.5 text-slate-800 focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">All File Types</option>
                    <option value="banks">Question Banks (.xml, .json)</option>
                    <option value="docs">Documents &amp; PDFs</option>
                    <option value="sheets">Spreadsheets &amp; CSVs</option>
                    <option value="folders">Folders Only</option>
                    <option value="images">Images &amp; Photos</option>
                  </select>
                </div>

                {/* Inline New Folder Form */}
                {isCreatingFolder && (
                  <form
                    onSubmit={handleCreateFolder}
                    className="p-3 bg-amber-50/70 border border-amber-200 rounded flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder={`Folder name inside "${currentFolder.name}"...`}
                      className="flex-1 text-xs font-mono bg-white border border-amber-300 rounded px-3 py-1.5 text-slate-900 focus:outline-none focus:border-amber-500"
                      autoFocus
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-mono font-bold uppercase rounded cursor-pointer"
                      >
                        Create Folder
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingFolder(false);
                          setNewFolderName('');
                        }}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-mono font-bold uppercase rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Files Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono font-bold uppercase text-slate-500 tracking-wider">
                      <th className="py-2.5 px-4">File / Folder Name</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Modified</th>
                      <th className="py-2.5 px-3 hidden md:table-cell">Size</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {loadingFiles ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-500 font-mono">
                          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                          Loading Google Drive contents...
                        </td>
                      </tr>
                    ) : files.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-500 font-mono">
                          No files or folders found in this view.
                        </td>
                      </tr>
                    ) : (
                      files.map((file) => {
                        const isFolder = file.mimeType === FOLDER_MIME_TYPE;
                        const canImport = !isFolder && isImportableBankFile(file);
                        const canPreview = !isFolder && isPreviewableTextFile(file);

                        return (
                          <tr key={file.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-0">
                                {renderFileIcon(file)}
                                <div className="min-w-0">
                                  {isFolder ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenFolder(file)}
                                      className="font-bold text-slate-900 hover:text-blue-600 text-left truncate block max-w-xs sm:max-w-sm cursor-pointer"
                                    >
                                      {file.name}
                                    </button>
                                  ) : (
                                    <span className="font-semibold text-slate-800 truncate block max-w-xs sm:max-w-sm">
                                      {file.name}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {isFolder ? 'Folder' : file.mimeType.replace('application/vnd.google-apps.', 'Google ')}
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3 hidden sm:table-cell text-slate-500 font-mono text-[11px] whitespace-nowrap">
                              {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : '—'}
                            </td>

                            <td className="py-3 px-3 hidden md:table-cell text-slate-500 font-mono text-[11px] whitespace-nowrap">
                              {isFolder ? '—' : formatDriveBytes(file.size)}
                            </td>

                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {canImport && (
                                  <button
                                    type="button"
                                    onClick={() => handleImportFromDriveFile(file)}
                                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-mono font-bold uppercase flex items-center gap-1 cursor-pointer"
                                    title="Import into ASTRA Question Bank"
                                  >
                                    <Layers className="w-3 h-3" />
                                    <span>Import Bank</span>
                                  </button>
                                )}

                                {canPreview && (
                                  <button
                                    type="button"
                                    onClick={() => handlePreviewFile(file)}
                                    disabled={loadingPreview}
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                    title="Preview file content"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {!isFolder && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadFile(file)}
                                    className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                                    title="Download file"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {file.webViewLink && (
                                  <a
                                    href={file.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                                    title="Open in Google Drive"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleRequestRename(file)}
                                  className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded cursor-pointer"
                                  title="Rename item"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleRequestTrash(file)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Move to Trash"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
          </div>

          {/* Right Sidebar: Recent Drive Activity & Quick Tips (3 cols) */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-md p-4 border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Clock className="w-4 h-4 text-blue-600" />
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800">
                  Recent Drive Activity
                </h3>
              </div>

              {activities.length === 0 ? (
                <p className="text-xs text-slate-400 font-mono py-4 text-center">
                  No recent Drive activity recorded.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {activities.map((act, idx) => (
                    <div key={idx} className="p-2.5 bg-slate-50 rounded border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                          {act.actionType}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {act.timestamp ? new Date(act.timestamp).toLocaleDateString() : ''}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-800 truncate">{act.targetTitle}</div>
                      <div className="text-[11px] font-mono text-slate-500">By {act.actorText}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-900 text-slate-200 rounded-md p-4 border border-slate-800 space-y-2">
              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-blue-400">
                Instructor Drive Workflow
              </h4>
              <ul className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                <li>• Click <strong>Backup Question Bank</strong> to archive topics in JSON or Moodle XML.</li>
                <li>• Click <strong>Import Bank</strong> on any <code>.xml</code> or <code>.json</code> file in Drive to load questions instantly.</li>
                <li>• Use <strong>Save to Google Drive</strong> inside Results History to export CSVs, Google Sheets, and PDF transcripts.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitRename}
            className="bg-white rounded-lg border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Rename Google Drive Item</h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                New Name
              </label>
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full text-sm font-mono bg-white border border-slate-300 rounded px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase rounded cursor-pointer"
              >
                Continue
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Backup Question Bank Modal */}
      {isBackupModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                Backup Question Bank to Drive
              </h3>
              <button
                type="button"
                onClick={() => setIsBackupModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                  Backup File Name
                </label>
                <input
                  type="text"
                  value={backupFileName}
                  onChange={(e) => setBackupFileName(e.target.value)}
                  className="w-full text-xs font-mono bg-white border border-slate-300 rounded px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                  Export Format
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBackupFormat('json')}
                    className={`p-2.5 rounded border text-left text-xs cursor-pointer ${
                      backupFormat === 'json'
                        ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div>ASTRA JSON (.json)</div>
                    <div className="text-[10px] text-slate-500 font-mono">Preserves all topics &amp; metadata</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupFormat('xml')}
                    className={`p-2.5 rounded border text-left text-xs cursor-pointer ${
                      backupFormat === 'xml'
                        ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div>Moodle XML (.xml)</div>
                    <div className="text-[10px] text-slate-500 font-mono">Portable LMS standard format</div>
                  </button>
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 rounded border border-slate-200 text-[11px] font-mono text-slate-600">
                Target Folder: <strong>{currentFolder.id === 'root' ? 'ASTRA.EDU Assessments' : currentFolder.name}</strong> ({Object.keys(questionBank).length} topics)
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBackupModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBackupQuestionBank}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-bold uppercase rounded cursor-pointer shadow-xs"
              >
                Save to Google Drive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{previewItem.file.name}</h3>
                <span className="text-[10px] font-mono text-slate-400">{previewItem.file.mimeType}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRequestPermanentDelete(previewItem.file)}
                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-mono font-bold uppercase flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="p-4 overflow-auto flex-1 text-xs font-mono text-slate-800 bg-slate-50 whitespace-pre-wrap break-words">
              {previewItem.content}
            </pre>
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Modal for Destructive/Mutating Actions */}
      <DriveConfirmModal
        state={confirmState}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }))}
      />
    </div>
  );
};
