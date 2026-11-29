import React, { useState, useEffect } from 'react';
import {
  Folder,
  FileCode2,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  Search,
  RefreshCw,
  UploadCloud,
  ChevronRight,
  HardDrive,
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import { Question } from '../types';
import {
  initDriveAuth,
  signInWithGoogleDrive,
  getDriveAccessToken,
  listDriveFiles,
  ensureAstraFolder,
  findDriveFileByName,
  uploadFileToDrive,
  downloadDriveFileText,
  DriveFileItem,
  DriveAuthError,
  FOLDER_MIME_TYPE
} from '../services/googleDrive';
import { parseMoodleXML } from '../utils/moodleParser';
import { GoogleSignInButton } from './GoogleSignInButton';
import { DriveConfirmModal, DriveConfirmState } from './DriveConfirmModal';

export type DrivePickerMode = 'import_bank' | 'export_file';

export interface DriveExportPayload {
  title: string;
  defaultFileName: string;
  content: string | Blob;
  mimeType: string;
  allowGoogleSheetConvert?: boolean;
  defaultConvertToSheet?: boolean;
}

interface GoogleDrivePickerModalProps {
  isOpen: boolean;
  mode: DrivePickerMode;
  onClose: () => void;
  onImportMoodleQuestions?: (topicName: string, questions: Question[]) => void;
  onImportBankJson?: (bank: Record<string, Question[]>) => void;
  exportPayload?: DriveExportPayload | null;
}

export const GoogleDrivePickerModal: React.FC<GoogleDrivePickerModalProps> = ({
  isOpen,
  mode,
  onClose,
  onImportMoodleQuestions,
  onImportBankJson,
  exportPayload
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(!getDriveAccessToken());
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; name: string }[]>([{ id: 'root', name: 'My Drive' }]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fileName, setFileName] = useState(exportPayload?.defaultFileName || 'export.csv');
  const [convertToSheet, setConvertToSheet] = useState<boolean>(Boolean(exportPayload?.defaultConvertToSheet));
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string; link?: string } | null>(null);
  const [confirmState, setConfirmState] = useState<DriveConfirmState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    variant: 'warning',
    onConfirm: () => {}
  });

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  useEffect(() => {
    if (exportPayload) {
      setFileName(exportPayload.defaultFileName);
      setConvertToSheet(Boolean(exportPayload.defaultConvertToSheet));
    }
  }, [exportPayload]);

  useEffect(() => {
    const unsub = initDriveAuth(
      () => setNeedsAuth(false),
      () => setNeedsAuth(true)
    );
    return () => unsub();
  }, []);

  const loadFolder = async (folderId = currentFolder.id, search = searchQuery) => {
    if (!getDriveAccessToken()) {
      setNeedsAuth(true);
      return;
    }
    setLoading(true);
    try {
      const res = await listDriveFiles({
        folderId,
        searchQuery: search,
        mimeFilter: mode === 'import_bank' ? 'banks' : 'folders'
      });
      setFiles(res.files || []);
      setNeedsAuth(false);
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusMessage({ type: 'error', text: err?.message || 'Unable to load Drive folder.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && getDriveAccessToken()) {
      setNeedsAuth(false);
      setStatusMessage(null);
      loadFolder(currentFolder.id, searchQuery);
    } else if (isOpen && !getDriveAccessToken()) {
      setNeedsAuth(true);
    }
  }, [isOpen, currentFolder.id, mode]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setStatusMessage(null);
    try {
      await signInWithGoogleDrive();
      setNeedsAuth(false);
      await loadFolder(currentFolder.id, searchQuery);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Google sign-in failed.' });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSelectFileToImport = async (file: DriveFileItem) => {
    setLoading(true);
    setStatusMessage(null);
    try {
      const content = await downloadDriveFileText(file.id, file.mimeType);
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.xml') || file.mimeType.includes('xml')) {
        const questions = parseMoodleXML(content);
        if (!questions || questions.length === 0) {
          setStatusMessage({ type: 'error', text: `No valid <question> items found in "${file.name}".` });
          return;
        }
        const topicName = file.name.replace(/\.xml$/i, '').trim() || 'Google Drive Import';
        onImportMoodleQuestions?.(topicName, questions);
        setStatusMessage({
          type: 'success',
          text: `Imported ${questions.length} question(s) into topic "${topicName}".`
        });
      } else if (lower.endsWith('.json') || file.mimeType.includes('json')) {
        const parsed = JSON.parse(content);
        const bankData: Record<string, Question[]> = parsed?.questionBank || parsed;
        if (!bankData || typeof bankData !== 'object' || Array.isArray(bankData)) {
          throw new Error('Selected JSON file is not a valid ASTRA.EDU Question Bank.');
        }
        onImportBankJson?.(bankData);
        setStatusMessage({
          type: 'success',
          text: `Imported ${Object.keys(bankData).length} topic(s) from "${file.name}".`
        });
      } else {
        setStatusMessage({ type: 'error', text: 'Please select a .xml (Moodle XML) or .json Question Bank file.' });
      }
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to import file from Google Drive.' });
    } finally {
      setLoading(false);
    }
  };

  const handleExportToDrive = async () => {
    if (!exportPayload || !fileName.trim()) return;
    setLoading(true);
    setStatusMessage(null);
    try {
      const targetFolderId =
        currentFolder.id === 'root' ? (await ensureAstraFolder()).id : currentFolder.id;

      const cleanName = convertToSheet
        ? fileName.trim().replace(/\.csv$/i, '')
        : fileName.trim();

      const existing = await findDriveFileByName(cleanName, targetFolderId);

      const performUpload = async (existingFileId?: string) => {
        const uploaded = await uploadFileToDrive({
          name: cleanName,
          content: exportPayload.content,
          mimeType: exportPayload.mimeType,
          targetMimeType: convertToSheet ? 'application/vnd.google-apps.spreadsheet' : undefined,
          parentId: targetFolderId,
          existingFileId
        });
        setStatusMessage({
          type: 'success',
          text: `Saved "${uploaded.name}" to Google Drive.`,
          link: uploaded.webViewLink
        });
      };

      if (existing) {
        setLoading(false);
        setConfirmState({
          isOpen: true,
          title: 'Overwrite Existing File in Drive?',
          description: `"${cleanName}" already exists in the selected folder. Confirm to replace the existing file with this updated export.`,
          items: [cleanName],
          confirmLabel: 'Overwrite File',
          variant: 'warning',
          onConfirm: async () => {
            setConfirmState((prev) => ({ ...prev, isProcessing: true }));
            try {
              await performUpload(existing.id);
            } catch (err: any) {
              if (err instanceof DriveAuthError) setNeedsAuth(true);
              setStatusMessage({ type: 'error', text: err?.message || 'Export failed.' });
            } finally {
              setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }));
            }
          }
        });
        return;
      }

      await performUpload();
    } catch (err: any) {
      if (err instanceof DriveAuthError) setNeedsAuth(true);
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to save to Google Drive.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden font-sans">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-base font-bold">
                {mode === 'import_bank'
                  ? 'Import Question Bank from Google Drive'
                  : exportPayload?.title || 'Save Export to Google Drive'}
              </h3>
              <p className="text-[11px] font-mono text-slate-400">
                {mode === 'import_bank'
                  ? 'Select a Moodle XML (.xml) or Question Bank (.json) file from your Drive'
                  : 'Choose destination folder and confirm export'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {statusMessage && (
            <div
              className={`p-3 rounded border text-xs font-mono flex items-center justify-between gap-3 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{statusMessage.text}</span>
              </div>
              {statusMessage.link && (
                <a
                  href={statusMessage.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold uppercase flex items-center gap-1 shrink-0"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {needsAuth ? (
            <div className="py-8 text-center space-y-4">
              <p className="text-sm text-slate-600">
                Sign in with Google to access your Google Drive files and folders.
              </p>
              <div className="flex justify-center">
                <GoogleSignInButton
                  onClick={handleSignIn}
                  disabled={isLoggingIn}
                  label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                />
              </div>
            </div>
          ) : (
            <>
              {mode === 'export_file' && exportPayload && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded space-y-3">
                  <div>
                    <label className="block text-[10px] font-mono font-bold uppercase text-slate-500 mb-1">
                      Destination File Name
                    </label>
                    <input
                      type="text"
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      className="w-full text-xs font-mono bg-white border border-slate-300 rounded px-3 py-2 text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {exportPayload.allowGoogleSheetConvert && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={convertToSheet}
                        onChange={(e) => setConvertToSheet(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Convert to native <strong>Google Sheets</strong> spreadsheet on upload</span>
                    </label>
                  )}

                  <div className="text-[11px] font-mono text-slate-500">
                    Destination Folder:{' '}
                    <strong className="text-slate-800">
                      {currentFolder.id === 'root' ? 'ASTRA.EDU Assessments (auto-created in My Drive)' : currentFolder.name}
                    </strong>
                  </div>
                </div>
              )}

              {/* Breadcrumbs + Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center flex-wrap gap-1 text-xs font-mono">
                  {breadcrumbs.map((b, idx) => (
                    <React.Fragment key={b.id}>
                      {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                      <button
                        type="button"
                        onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                        className={`px-2 py-1 rounded cursor-pointer ${
                          idx === breadcrumbs.length - 1
                            ? 'bg-blue-100 text-blue-900 font-bold'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {b.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadFolder(currentFolder.id, searchQuery);
                      }}
                      placeholder="Filter files..."
                      className="pl-8 pr-3 py-1 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => loadFolder(currentFolder.id, searchQuery)}
                    className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* File / Folder List */}
              <div className="border border-slate-200 rounded divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {loading ? (
                  <div className="p-8 text-center text-xs font-mono text-slate-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading Google Drive...
                  </div>
                ) : files.length === 0 ? (
                  <div className="p-8 text-center text-xs font-mono text-slate-500">
                    {mode === 'import_bank'
                      ? 'No folders or XML/JSON question bank files found here.'
                      : 'No subfolders found here. You can save directly into this location.'}
                  </div>
                ) : (
                  files.map((file) => {
                    const isFolder = file.mimeType === FOLDER_MIME_TYPE;
                    return (
                      <div
                        key={file.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isFolder ? (
                            <Folder className="w-4 h-4 text-amber-500 fill-amber-100 shrink-0" />
                          ) : file.name.toLowerCase().endsWith('.xml') || file.name.toLowerCase().endsWith('.json') ? (
                            <FileCode2 className="w-4 h-4 text-indigo-600 shrink-0" />
                          ) : file.mimeType.includes('spreadsheet') ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : file.mimeType.includes('pdf') ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : (
                            <FileIcon className="w-4 h-4 text-slate-500 shrink-0" />
                          )}

                          <span className="text-xs font-semibold text-slate-800 truncate">{file.name}</span>
                        </div>

                        {isFolder ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setBreadcrumbs((prev) => [...prev, { id: file.id, name: file.name }]);
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-mono font-bold uppercase cursor-pointer shrink-0"
                          >
                            Open
                          </button>
                        ) : (
                          mode === 'import_bank' && (
                            <button
                              type="button"
                              onClick={() => handleSelectFileToImport(file)}
                              className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-mono font-bold uppercase cursor-pointer shrink-0"
                            >
                              Import
                            </button>
                          )
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-mono font-bold uppercase rounded cursor-pointer"
          >
            Close
          </button>
          {mode === 'export_file' && !needsAuth && (
            <button
              type="button"
              disabled={loading || !fileName.trim()}
              onClick={handleExportToDrive}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Save to Google Drive</span>
            </button>
          )}
        </div>
      </div>

      <DriveConfirmModal
        state={confirmState}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false, isProcessing: false }))}
      />
    </div>
  );
};
