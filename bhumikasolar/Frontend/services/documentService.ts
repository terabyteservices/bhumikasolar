import { DocumentTag, Project, ProjectStep, ProjectDocument } from '../types';

export function inferDocumentTag(stepCode: string): DocumentTag {
  if (stepCode === 'REG') return 'KYC';
  if (stepCode === 'VA_UPLOAD') return 'VA';
  if (stepCode === 'UPCL_PPA' || stepCode === 'NOTARY') return 'PPA';
  if (stepCode === 'METER_RECEIPT' || stepCode === 'METER_INSTALL') return 'METER';
  if (stepCode === 'JIR') return 'JIR';
  return 'OTHER';
}

export function ensureClientFolder(project: Project): Project {
  if (project.clientFolder) return project;
  return {
    ...project,
    clientFolder: {
      localId: `client_${project.id}`,
      createdAt: new Date().toISOString()
    }
  };
}

export function uploadProjectDocument(args: {
  project: Project;
  stepCode: string;
  tag: DocumentTag;
  fileName: string;
  uploadedBy: string;
}): Project {
  const { project, stepCode, tag, fileName, uploadedBy } = args;
  const now = new Date().toISOString();

  const withFolder = ensureClientFolder(project);

  const existingDocs = withFolder.documents || [];
  const existingSame = existingDocs
    .filter(d => d.stepCode === stepCode && d.tag === tag && d.fileName === fileName)
    .sort((a, b) => b.version - a.version)[0];

  const version = existingSame ? existingSame.version + 1 : 1;

  const newDoc: ProjectDocument = {
    id: Math.random().toString(36).slice(2, 10),
    stepCode,
    tag,
    fileName,
    version,
    uploadedBy,
    uploadedAt: now
  };

  const updatedDocs = [...existingDocs, newDoc];

  const updatedSteps: ProjectStep[] = withFolder.steps.map(s => {
    if (s.stepCode !== stepCode) return s;
    return {
      ...s,
      documents: [...(s.documents || []), `${fileName} (v${version})`]
    };
  });

  return {
    ...withFolder,
    steps: updatedSteps,
    documents: updatedDocs
  };
}
