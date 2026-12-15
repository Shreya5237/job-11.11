import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, Trash2, Upload } from 'lucide-react';
import type { ResumeRecord } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { SupabaseResumeRepository } from '@/repositories/supabase/SupabaseResumeRepository';

export function ResumePage() {
  const { user, services } = useApp();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: resumes = [] } = useQuery({
    queryKey: ['resumes', user?.id],
    queryFn: () => services.resumeRepo.listResumes(user!.id),
    enabled: Boolean(user?.id),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toUpperCase();
      const fileType = (['PDF', 'DOC', 'DOCX', 'TXT'].includes(ext ?? '') ? ext : 'PDF') as
        | 'PDF'
        | 'DOC'
        | 'DOCX'
        | 'TXT';
      const rawText = await services.resumeParser.extractText(file);
      const parsedData = await services.resumeParser.parseStructured(rawText);

      let storagePath = `local/${user.id}/${file.name}`;
      if (services.resumeRepo instanceof SupabaseResumeRepository) {
        storagePath = await services.resumeRepo.uploadFileToPrivateBucket(user.id, file);
      }

      await services.resumeRepo.saveResume({
        userId: user.id,
        fileName: file.name,
        fileType,
        storagePath,
        fileSizeBytes: file.size,
        rawText,
        parsedData,
        isPrimary: true,
      });

      queryClient.invalidateQueries({ queryKey: ['resumes', user.id] });
      queryClient.invalidateQueries({ queryKey: ['primaryResume', user.id] });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Resume upload failed';
      setErrorMsg(msg);
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async (resume: ResumeRecord) => {
    if (services.resumeRepo instanceof SupabaseResumeRepository) {
      const url = await services.resumeRepo.getSignedPreviewUrl(resume.storagePath);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
    }
    setPreviewText(resume.rawText || JSON.stringify(resume.parsedData, null, 2));
  };

  const handleDelete = async (resumeId: string) => {
    if (!user) return;
    await services.resumeRepo.deleteResume(user.id, resumeId);
    queryClient.invalidateQueries({ queryKey: ['resumes', user.id] });
    queryClient.invalidateQueries({ queryKey: ['primaryResume', user.id] });
  };

  const handleSetPrimary = async (resumeId: string) => {
    if (!user) return;
    await services.resumeRepo.setPrimaryResume?.(user.id, resumeId);
    queryClient.invalidateQueries({ queryKey: ['resumes', user.id] });
    queryClient.invalidateQueries({ queryKey: ['primaryResume', user.id] });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">My Resume</h2>
          <p className="text-xs text-[#64748B]">
            Upload, replace, preview, or delete your resumes stored in private Supabase Storage.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#5249F5]">
          <Upload className="h-4 w-4" />
          {uploading ? 'Analyzing...' : 'Upload / Replace Resume'}
          <input type="file" accept=".pdf,.doc,.docx,.txt" className="hidden" onChange={handleUpload} />
        </label>
      </div>

      {errorMsg && <p className="text-xs text-[#DC2626]">{errorMsg}</p>}

      {resumes.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No resume uploaded yet"
          description="Upload a PDF, DOC, or DOCX resume to power Sambo's semantic matching."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {resumes.map((r) => (
            <Card key={r.id}>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle>{r.fileName}</CardTitle>
                  <CardDescription>
                    {r.fileType} • {(r.fileSizeBytes / 1024).toFixed(1)} KB • Uploaded{' '}
                    {new Date(r.createdAt).toLocaleDateString()}
                  </CardDescription>
                </div>
                {r.isPrimary && <Badge variant="success">Primary</Badge>}
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...r.parsedData.programmingLanguages,
                    ...r.parsedData.technicalSkills,
                    ...r.parsedData.frameworks,
                  ]
                    .slice(0, 12)
                    .map((s) => (
                      <Badge key={s} variant="accent">
                        {s}
                      </Badge>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => handlePreview(r)}>
                      <ExternalLink className="h-3.5 w-3.5" /> Preview
                    </Button>
                    {!r.isPrimary && (
                      <Button type="button" size="sm" variant="outline" onClick={() => handleSetPrimary(r.id)}>
                        Set as Primary
                      </Button>
                    )}
                  </div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => handleDelete(r.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" /> Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {previewText && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Resume Text Preview</CardTitle>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewText(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-[#172033]">
              {previewText}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
