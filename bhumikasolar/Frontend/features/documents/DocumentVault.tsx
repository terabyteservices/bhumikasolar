
import React, { useRef } from 'react';
import { DocumentTag, Project } from '../../types';
import { getWorkflowSteps } from '../../services/workflowEngine';
import { inferDocumentTag } from '../../services/documentService';
import { Folder, Upload, File, MoreVertical, Search, Shield, X, Eye, Download, Trash2 } from 'lucide-react';

interface DocumentVaultProps {
  project: Project;
  canUpload: (stepCode: string) => boolean;
  onUpload: (stepCode: string, tag: DocumentTag, file: File) => void;
  clientFolderName: string;
  onChangeClientFolderName: (name: string) => void;
  onOpen: (docId: string) => void;
  onDownload: (docId: string) => void;
  onDelete: (docId: string) => void;
}

export const DocumentVault: React.FC<DocumentVaultProps> = ({ project, canUpload, onUpload, clientFolderName, onChangeClientFolderName, onOpen, onDownload, onDelete }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedStep, setSelectedStep] = React.useState<string | null>(null);
  const [selectedTag, setSelectedTag] = React.useState<DocumentTag | null>(null);
  const [isUploadOpen, setIsUploadOpen] = React.useState(false);
  const workflowSteps = getWorkflowSteps(project.workflowType);

  const tags: DocumentTag[] = ['KYC', 'PPA', 'VA', 'METER', 'JIR', 'OTHER'];

  const docs = project.documents || [];

  const stepsForTag = (tag: DocumentTag) => {
    return workflowSteps.filter(s => inferDocumentTag(s.code) === tag);
  };

  const openUpload = (tag: DocumentTag) => {
    setSelectedTag(tag);
    const eligibleSteps = stepsForTag(tag).filter(s => canUpload(s.code));
    setSelectedStep(eligibleSteps[0]?.code || null);
    setIsUploadOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && selectedStep && selectedTag) {
      onUpload(selectedStep, selectedTag, file);
      setIsUploadOpen(false);
      setSelectedStep(null);
      setSelectedTag(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-slate-800">Project Files</h3>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Search docs..." className="pl-9 pr-4 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm" />
          </div>
          <button className="p-2 text-slate-400 hover:text-primary transition-colors">
            <Shield size={20} />
          </button>
        </div>
      </div>

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
      />

      {isUploadOpen && selectedTag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-800">Upload Document</h4>
                <p className="text-xs text-slate-400">Tag: {selectedTag}</p>
              </div>
              <button
                onClick={() => {
                  setIsUploadOpen(false);
                  setSelectedStep(null);
                  setSelectedTag(null);
                }}
                className="p-2 rounded-lg hover:bg-slate-50 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Workflow Stage Folder</label>
                  <select
                    value={selectedStep || ''}
                    onChange={(e) => setSelectedStep(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {stepsForTag(selectedTag).map(step => (
                      <option key={step.code} value={step.code} disabled={!canUpload(step.code)}>
                        {step.name} {canUpload(step.code) ? '' : '(No permission)'}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!selectedStep || !canUpload(selectedStep)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 disabled:opacity-40"
                >
                  <Upload size={18} /> Choose File
                </button>

                <p className="text-[10px] text-slate-400">Uploading the same filename again will create a new version.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tags.map(tag => {
          const tagDocs = docs
            .filter(d => d.tag === tag)
            .sort((a, b) => (b.uploadedAt.localeCompare(a.uploadedAt)) || (b.version - a.version));

          const uploadable = stepsForTag(tag).some(s => canUpload(s.code));

          return (
            <div key={tag} className="bg-white rounded-xl border border-slate-200 p-4 hover:border-primary/15 transition-all">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-primary/10 text-primary rounded-lg">
                    <Folder size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 truncate max-w-[150px]">{tag}</h4>
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">{tagDocs.length} Files</p>
                  </div>
                </div>
                {uploadable && (
                  <button
                    onClick={() => openUpload(tag)}
                    className="p-1.5 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                  >
                    <Upload size={18} />
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {tagDocs.length > 0 ? (
                  tagDocs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg group">
                      <div className="flex items-center gap-2 min-w-0">
                        <File size={14} className="text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs text-slate-600 truncate">{doc.fileName} <span className="text-slate-400">v{doc.version}</span></div>
                          <div className="text-[10px] text-slate-400 truncate">{doc.stepCode} • {doc.uploadedBy} • {new Date(doc.uploadedAt).toLocaleString()}</div>
                        </div>
                      </div>
                      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1.5 transition-opacity">
                        <button
                          onClick={() => onOpen(doc.id)}
                          disabled={!doc.url}
                          className="px-2 py-1 rounded text-[10px] font-bold border border-slate-200 text-slate-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                        >
                          <Eye size={12} /> View
                        </button>
                        <button
                          onClick={() => onDownload(doc.id)}
                          disabled={!doc.url}
                          className="px-2 py-1 rounded text-[10px] font-bold border border-blue-200 text-blue-600 hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                        >
                          <Download size={12} /> Download
                        </button>
                        <button
                          onClick={() => onDelete(doc.id)}
                          className="px-2 py-1 rounded text-[10px] font-bold border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center gap-1"
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-4 text-xs text-slate-400 italic">
                    No documents uploaded yet
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
