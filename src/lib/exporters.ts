import { supabase } from './supabase';
import { logActivity, sanitizeFilename, sha256Hex } from './activity';
import { assertStorageSpaceAvailable } from './storage';
import type { BackupRecord, Story } from '../types/database';

function htmlToParagraphs(html: string): Array<{ type: 'h1' | 'h2' | 'p' | 'li'; text: string }> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html || '<p></p>', 'text/html');
  const blocks: Array<{ type: 'h1' | 'h2' | 'p' | 'li'; text: string }> = [];

  const walk = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'h1') {
      const text = node.textContent?.trim();
      if (text) blocks.push({ type: 'h1', text });
    } else if (tag === 'h2' || tag === 'h3') {
      const text = node.textContent?.trim();
      if (text) blocks.push({ type: 'h2', text });
    } else if (tag === 'li') {
      const text = node.textContent?.trim();
      if (text) blocks.push({ type: 'li', text });
    } else if (tag === 'p' || tag === 'blockquote') {
      const text = node.textContent?.trim();
      if (text) blocks.push({ type: 'p', text });
    } else {
      Array.from(node.children).forEach(walk);
    }
  };

  Array.from(doc.body.children).forEach(walk);
  if (blocks.length === 0 && doc.body.textContent?.trim()) {
    blocks.push({ type: 'p', text: doc.body.textContent.trim() });
  }
  return blocks;
}

export async function exportStoryToPdf(story: Story): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = 64;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 56) {
      doc.addPage();
      y = 56;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(41, 121, 255);
  doc.text(`MATH LOK ∞  •  ${story.category.toUpperCase()}`, margin, y);
  y += 22;

  doc.setFontSize(22);
  doc.setTextColor(11, 31, 54);
  const titleLines = doc.splitTextToSize(story.title || 'Untitled Story', maxWidth) as string[];
  doc.text(titleLines, margin, y);
  y += titleLines.length * 26 + 4;

  if (story.description) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(11);
    doc.setTextColor(90, 105, 125);
    const descLines = doc.splitTextToSize(story.description, maxWidth) as string[];
    doc.text(descLines, margin, y);
    y += descLines.length * 16 + 10;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(110, 125, 145);
  doc.text(
    `${story.word_count} words • ${story.reading_time_min} min read • Updated ${new Date(story.updated_at).toLocaleDateString()}`,
    margin,
    y
  );
  y += 14;
  doc.setDrawColor(210, 222, 236);
  doc.line(margin, y, pageWidth - margin, y);
  y += 24;

  const blocks = htmlToParagraphs(story.content_html);
  for (const block of blocks) {
    if (block.type === 'h1') {
      ensureSpace(36);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(11, 31, 54);
      const lines = doc.splitTextToSize(block.text, maxWidth) as string[];
      doc.text(lines, margin, y);
      y += lines.length * 20 + 8;
    } else if (block.type === 'h2') {
      ensureSpace(30);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(25, 65, 120);
      const lines = doc.splitTextToSize(block.text, maxWidth) as string[];
      doc.text(lines, margin, y);
      y += lines.length * 17 + 6;
    } else if (block.type === 'li') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(`• ${block.text}`, maxWidth - 12) as string[];
      ensureSpace(lines.length * 16 + 6);
      doc.text(lines, margin + 8, y);
      y += lines.length * 16 + 4;
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(block.text, maxWidth) as string[];
      for (const line of lines) {
        ensureSpace(18);
        doc.text(line, margin, y);
        y += 16;
      }
      y += 8;
    }
  }

  const filename = `${sanitizeFilename(story.title || 'story')}.pdf`;
  doc.save(filename);
}

export async function exportStoryToDocx(story: Story): Promise<void> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx');
  const blocks = htmlToParagraphs(story.content_html);

  const children = [
    new Paragraph({
      text: story.title || 'Untitled Story',
      heading: HeadingLevel.TITLE,
    }),
    ...(story.description
      ? [
          new Paragraph({
            children: [new TextRun({ text: story.description, italics: true, color: '475569' })],
          }),
        ]
      : []),
    new Paragraph({
      children: [
        new TextRun({
          text: `Category: ${story.category} | ${story.word_count} words | ${story.reading_time_min} min read | MATH LOK ∞`,
          size: 20,
          color: '64748B',
        }),
      ],
    }),
    new Paragraph({ text: '' }),
    ...blocks.map((block) => {
      if (block.type === 'h1') {
        return new Paragraph({ text: block.text, heading: HeadingLevel.HEADING_1 });
      }
      if (block.type === 'h2') {
        return new Paragraph({ text: block.text, heading: HeadingLevel.HEADING_2 });
      }
      if (block.type === 'li') {
        return new Paragraph({ text: block.text, bullet: { level: 0 } });
      }
      return new Paragraph({
        children: [new TextRun({ text: block.text, size: 24 })],
        spacing: { after: 160 },
      });
    }),
  ];

  const document = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(document);
  triggerBlobDownload(blob, `${sanitizeFilename(story.title || 'story')}.docx`);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface UniverseExportPayload {
  schemaVersion: number;
  exportedAt: string;
  userId: string;
  profile: Record<string, unknown> | null;
  folders: unknown[];
  stories: unknown[];
  notes: unknown[];
  math_entries: unknown[];
  formulas: unknown[];
  files_metadata: unknown[];
  workspace_sessions: unknown[];
  knowledge_links: unknown[];
}

export async function gatherUniverseExport(userId: string): Promise<UniverseExportPayload> {
  const [profile, folders, stories, notes, mathEntries, formulas, files, workspaces, links] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('folders').select('*').eq('user_id', userId),
      supabase.from('stories').select('*').eq('user_id', userId),
      supabase.from('notes').select('*').eq('user_id', userId),
      supabase.from('math_entries').select('*').eq('user_id', userId),
      supabase.from('formulas').select('*').eq('user_id', userId),
      supabase.from('files').select('*').eq('user_id', userId),
      supabase.from('workspace_sessions').select('*').eq('user_id', userId),
      supabase.from('knowledge_links').select('*').eq('user_id', userId),
    ]);

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    userId,
    profile: (profile.data as Record<string, unknown> | null) ?? null,
    folders: folders.data ?? [],
    stories: stories.data ?? [],
    notes: notes.data ?? [],
    math_entries: mathEntries.data ?? [],
    formulas: formulas.data ?? [],
    files_metadata: files.data ?? [],
    workspace_sessions: workspaces.data ?? [],
    knowledge_links: links.data ?? [],
  };
}

export async function createVerifiedCloudBackup(userId: string): Promise<BackupRecord> {
  const payload = await gatherUniverseExport(userId);
  const jsonText = JSON.stringify(payload, null, 2);
  const checksum = await sha256Hex(jsonText);
  const blob = new Blob([jsonText], { type: 'application/json' });
  await assertStorageSpaceAvailable(blob.size);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const storagePath = `${userId}/_backups/mathlok-backup-${timestamp}.json`;

  const { error: uploadError } = await supabase.storage
    .from('vault-files')
    .upload(storagePath, blob, { contentType: 'application/json', upsert: false });

  if (uploadError) {
    throw new Error(`Backup upload failed: ${uploadError.message}`);
  }

  // Verify the uploaded object can actually be downloaded and matches SHA-256 checksum
  const { data: downloadedBlob, error: downloadError } = await supabase.storage
    .from('vault-files')
    .download(storagePath);

  if (downloadError || !downloadedBlob) {
    throw new Error(`Backup verification download failed: ${downloadError?.message ?? 'Missing blob'}`);
  }

  const downloadedText = await downloadedBlob.text();
  const verifiedChecksum = await sha256Hex(downloadedText);
  if (verifiedChecksum !== checksum) {
    throw new Error('Backup checksum verification failed after cloud write.');
  }

  const itemCounts = {
    stories: payload.stories.length,
    notes: payload.notes.length,
    formulas: payload.formulas.length,
    math_entries: payload.math_entries.length,
    files: payload.files_metadata.length,
    folders: payload.folders.length,
  };

  const { data: record, error: insertError } = await supabase
    .from('backups')
    .insert({
      user_id: userId,
      storage_path: storagePath,
      size_bytes: downloadedBlob.size,
      item_counts: itemCounts,
      checksum,
      verified: true,
    })
    .select()
    .single();

  if (insertError || !record) {
    throw new Error(`Failed to record verified backup: ${insertError?.message ?? 'Unknown error'}`);
  }

  await supabase
    .from('profiles')
    .update({ last_backup_at: new Date().toISOString() })
    .eq('id', userId);

  await logActivity({
    userId,
    action: 'backed_up',
    entityType: 'system',
    entityId: record.id,
    entityTitle: `Verified Cloud Backup (${Object.values(itemCounts).reduce((a, b) => a + b, 0)} items)`,
    details: { checksum, size_bytes: downloadedBlob.size },
  });

  return record as BackupRecord;
}

export async function restoreFromUniversePayload(
  userId: string,
  payload: Partial<UniverseExportPayload>
): Promise<{ restoredCount: number }> {
  let restoredCount = 0;

  const upsertRows = async (table: string, rows: unknown[] | undefined) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    const sanitized = rows.map((row) => ({
      ...(row as Record<string, unknown>),
      user_id: userId,
    }));
    const { error } = await supabase.from(table).upsert(sanitized, { onConflict: 'id' });
    if (error) {
      throw new Error(`Restore failed on ${table}: ${error.message}`);
    }
    restoredCount += sanitized.length;
  };

  await upsertRows('folders', payload.folders);
  await upsertRows('stories', payload.stories);
  await upsertRows('notes', payload.notes);
  await upsertRows('math_entries', payload.math_entries);
  await upsertRows('formulas', payload.formulas);
  await upsertRows('workspace_sessions', payload.workspace_sessions);
  await upsertRows('knowledge_links', payload.knowledge_links);

  await logActivity({
    userId,
    action: 'restored',
    entityType: 'system',
    entityTitle: `Restored ${restoredCount} knowledge records from backup`,
  });

  return { restoredCount };
}
