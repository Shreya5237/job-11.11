import type { IResumeRepository, ParsedResumeData, ResumeRecord, UUID } from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

const MIME_BY_FILE_TYPE: Record<ResumeRecord['fileType'], string> = {
  PDF: 'application/pdf',
  DOC: 'application/msword',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  TXT: 'text/plain',
};

function inferFileTypeFromMime(mime?: string | null, fileName?: string): ResumeRecord['fileType'] {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'application/msword') return 'DOC';
  if (mime?.includes('wordprocessingml')) return 'DOCX';
  if (mime === 'text/plain') return 'TXT';
  const ext = fileName?.split('.').pop()?.toUpperCase();
  if (ext === 'DOC' || ext === 'DOCX' || ext === 'TXT' || ext === 'PDF') return ext;
  return 'PDF';
}

export class SupabaseResumeRepository implements IResumeRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listResumes(userId: UUID): Promise<ResumeRecord[]> {
    const { data, error } = await this.client
      .from('resumes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map(this.mapRow);
  }

  public async getPrimaryResume(userId: UUID): Promise<ResumeRecord | null> {
    const { data, error } = await this.client
      .from('resumes')
      .select('*')
      .eq('user_id', userId)
      .eq('is_primary', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data ? this.mapRow(data) : null;
  }

  public async saveResume(input: Omit<ResumeRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ResumeRecord> {
    if (input.isPrimary) {
      await this.client
        .from('resumes')
        .update({ is_primary: false })
        .eq('user_id', input.userId);
    }

    const fileHash = `${input.fileName}:${input.fileSizeBytes}:${Date.now()}`;

    const { data, error } = await this.client
      .from('resumes')
      .insert({
        user_id: input.userId,
        version_name: input.fileName,
        target_category: 'CSE',
        file_name: input.fileName,
        file_path: input.storagePath,
        mime_type: MIME_BY_FILE_TYPE[input.fileType] ?? 'application/pdf',
        file_size_bytes: input.fileSizeBytes,
        file_hash: fileHash,
        extracted_text: input.rawText ?? null,
        parsed_data: input.parsedData,
        parse_status: 'parsed',
        is_primary: input.isPrimary,
      })
      .select()
      .single();

    if (error) throw error;
    return this.mapRow(data);
  }

  public async updateParsedData(userId: UUID, resumeId: UUID, parsedData: ParsedResumeData): Promise<ResumeRecord> {
    const { data, error } = await this.client
      .from('resumes')
      .update({ parsed_data: parsedData })
      .eq('id', resumeId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return this.mapRow(data);
  }

  public async deleteResume(userId: UUID, resumeId: UUID): Promise<void> {
    const { data: existing } = await this.client
      .from('resumes')
      .select('*')
      .eq('id', resumeId)
      .eq('user_id', userId)
      .maybeSingle();

    const pathToRemove = (existing?.storage_path as string | undefined) ?? (existing?.file_path as string | undefined);
    if (pathToRemove) {
      await this.client.storage.from('resumes').remove([pathToRemove]);
    }

    const { error } = await this.client
      .from('resumes')
      .delete()
      .eq('id', resumeId)
      .eq('user_id', userId);

    if (error) throw error;
  }

  public async uploadFileToPrivateBucket(userId: UUID, file: File): Promise<string> {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${userId}/${Date.now()}-${safeName}`;
    const { error } = await this.client.storage.from('resumes').upload(storagePath, file, {
      upsert: false,
      contentType: file.type || 'application/pdf',
    });
    if (error) throw error;
    return storagePath;
  }

  public async getSignedPreviewUrl(storagePath: string): Promise<string | null> {
    const { data, error } = await this.client.storage.from('resumes').createSignedUrl(storagePath, 300);
    if (error) return null;
    return data.signedUrl;
  }

  private mapRow(row: Record<string, unknown>): ResumeRecord {
    const fileName = row.file_name as string;
    const fileType =
      (row.file_type as ResumeRecord['fileType'] | undefined) ??
      inferFileTypeFromMime(row.mime_type as string | null, fileName);
    const storagePath =
      (row.storage_path as string | undefined) ??
      (row.file_path as string | undefined) ??
      '';
    const rawText =
      (row.raw_text as string | null | undefined) ??
      (row.extracted_text as string | null | undefined) ??
      null;

    return {
      id: row.id as string,
      userId: row.user_id as string,
      fileName,
      fileType,
      storagePath,
      fileSizeBytes: Number(row.file_size_bytes ?? 0),
      rawText,
      parsedData: (row.parsed_data ?? {}) as ParsedResumeData,
      isPrimary: Boolean(row.is_primary),
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}
