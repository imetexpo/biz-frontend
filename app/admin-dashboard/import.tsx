'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';

type ImportJobPayload = {
  status: string;
  totalRows: number;
  processedRows: number;
  successCount: number;
  errorCount: number;
  errors?: { row: number; message: string }[] | null;
  importedSummary?: { title: string; organizerEmail: string; organizerWasNew?: boolean }[] | null;
};

const MINIMAL_IMPORT_HEADERS = [
  'eventTitle',
  'edition',
  'eventType',
  'eventCategoryNames',
  'eventDescription',
  'startDate',
  'endDate',
  'startTime',
  'endTime',
  'organizerEmail',
  'organizerName',
  'venueEmail',
  'venueName',
  'images',
] as const;

const MINIMAL_SAMPLE_ROW = [
  'Tech Expo 2025',
  '2025 Edition',
  'CONFERENCE',
  'Technology,AI',
  'Annual innovation conference showcasing latest technologies',
  '2025-05-01',
  '2025-05-03',
  '10:00',
  '18:00',
  'john@techexpo.com',
  'John Doe',
  'info@sfcc.com',
  'San Francisco Convention Center',
  'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=1200,https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=1200',
] as const;

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [jobProgress, setJobProgress] = useState<{ processed: number; total: number; status: string } | null>(null);
  const [result, setResult] = useState<{
    imported: string[];
    errors?: string[];
    skippedDuplicates?: string[];
  } | null>(null);

  const handleUpload = async () => {
    if (!file) {
      alert('Please select a CSV or Excel file');
      return;
    }

    setLoading(true);
    setMessage('Uploading to API server...');
    setResult(null);
    setJobProgress(null); // reset only when starting new run

    const formData = new FormData();
    formData.append('file', file);

    try {
      const start = await apiFetch<{ success?: boolean; jobId?: string; error?: string }>('/api/admin/events/import', {
        method: 'POST',
        body: formData,
        auth: true,
      });

      if (!start.success || !start.jobId) {
        setMessage(`❌ ${start.error || 'Import failed to start. Are you logged in as admin?'}`);
        return;
      }

      setMessage('Processing import on backend...');

      let last: ImportJobPayload | null = null;
      for (let i = 0; i < 600; i++) {
        const res = await apiFetch<{ success?: boolean; job?: ImportJobPayload }>(
          `/api/admin/events/import/${start.jobId}`,
          { auth: true },
        );
        if (!res.success || !res.job) break;
        last = res.job;
        setJobProgress({
          processed: res.job.processedRows,
          total: res.job.totalRows,
          status: res.job.status,
        });
        if (res.job.status === 'COMPLETED' || res.job.status === 'FAILED') break;
        await new Promise((r) => setTimeout(r, 1200));
      }

      if (!last) {
        setMessage('❌ Could not read import job status.');
        return;
      }

      const summary = Array.isArray(last.importedSummary) ? last.importedSummary : [];
      const imported = summary.map((s) => s.title);
      const rawErr = Array.isArray(last.errors) ? last.errors : [];
      const allMessages = rawErr.map((e) => `Row ${e.row}: ${e.message}`);
      const skippedDuplicates = allMessages.filter((m) => m.includes('Duplicate (skipped)'));
      const errors = allMessages.filter((m) => !m.includes('Duplicate (skipped)'));
      const dupCount = skippedDuplicates.length;
      const errCount = errors.length;

      setMessage(
        last.status === 'FAILED' && imported.length === 0
          ? `❌ Import failed (${last.errorCount} row issue(s)).`
          : `✅ Import finished: ${last.successCount} created${dupCount ? `, ${dupCount} duplicate(s) skipped` : ''}${errCount ? `, ${errCount} error(s)` : ''}. Organizers receive a thank-you email when SMTP is configured.`,
      );
      setResult({
        imported,
        errors: errors.length ? errors : undefined,
        skippedDuplicates: skippedDuplicates.length ? skippedDuplicates : undefined,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      setMessage(`❌ ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = () => {
    // Create TSV (Tab-Separated Values) content
    const tsvRows = [MINIMAL_IMPORT_HEADERS.join('\t'), MINIMAL_SAMPLE_ROW.join('\t')];
    const tsvContent = tsvRows.join('\n');
    
    const blob = new Blob([tsvContent], { type: 'text/tab-separated-values;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = 'event_import_template.tsv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    setMessage('📥 Template downloaded (minimal fields). Slug/subtitle auto-generated; default time is 10:00 to 18:00 when time columns are blank.');
  };

  const handleDownloadCSVTemplate = () => {
    // Proper CSV escaping
    const escapeCSV = (field: any) => {
      if (field === null || field === undefined) return '';
      const stringField = String(field);
      if (stringField.includes(',') || stringField.includes('"') || stringField.includes('\n')) {
        return `"${stringField.replace(/"/g, '""')}"`;
      }
      return stringField;
    };

    const csvRows = [MINIMAL_IMPORT_HEADERS.map(escapeCSV).join(','), MINIMAL_SAMPLE_ROW.map(escapeCSV).join(',')];
    const csvContent = csvRows.join('\r\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = 'event_import_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    setMessage('📥 CSV template downloaded (minimal fields). Slug/subtitle auto-generated; default time is 10:00 to 18:00.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      const validTypes = ['.csv', '.tsv', '.xlsx', '.xls', '.txt'];
      const fileExtension = selectedFile.name.substring(selectedFile.name.lastIndexOf('.')).toLowerCase();
      
      if (validTypes.includes(fileExtension)) {
        setFile(selectedFile);
        setMessage(`📄 Selected: ${selectedFile.name}`);
        setResult(null);
      } else {
        alert('Please select a CSV, TSV, or Excel file (.csv, .tsv, .xlsx, .xls)');
        e.target.value = '';
      }
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto bg-white rounded-lg shadow-md p-8">
        <h1 className="text-3xl font-bold text-gray-800 mb-2">Event Data Import</h1>
        <p className="text-gray-600 mb-8">
          Import multiple events with minimal fields. Slug and subtitle are auto-generated from title.
        </p>

        {/* Download Template Section */}
        <div className="mb-10 p-6 bg-blue-50 rounded-lg border border-blue-200">
          <h2 className="text-xl font-semibold text-blue-800 mb-3">📥 Step 1: Download Template</h2>
          <p className="text-blue-700 mb-4">
            Choose your preferred format. <strong>TSV works better with Excel</strong>. Template includes only required + core optional fields.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={handleDownloadTemplate}
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition duration-200"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Download TSV Template (Recommended)
            </button>
            
            <button
              onClick={handleDownloadCSVTemplate}
              className="bg-green-600 hover:bg-green-700 text-white font-medium py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition duration-200"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Download CSV Template
            </button>
          </div>
          
          <div className="mt-4 text-sm text-blue-600">
            <p className="font-semibold">⚠️ IMPORTANT: Keep dates in YYYY-MM-DD and time in HH:mm (24h) or hh:mm AM/PM</p>
            <p><strong>Default time:</strong> If startTime/endTime are blank, import uses 10:00 AM to 6:00 PM</p>
            <p><strong>Organizer/Venue mapping:</strong> Provide at least one identifier (email or name)</p>
            <p><strong>Many events, same organizer:</strong> Use one spreadsheet row per event. Repeat the same <code className="bg-blue-100 px-1 rounded text-xs">organizerEmail</code> on each row, set a unique <code className="bg-blue-100 px-1 rounded text-xs">eventTitle</code> and dates, and set <code className="bg-blue-100 px-1 rounded text-xs">venueEmail</code> or <code className="bg-blue-100 px-1 rounded text-xs">venueName</code> to the correct venue for that event (each row can point to a different venue). Prefer organizer email so every row attaches to the same organizer account.</p>
            <p><strong>Duplicates:</strong> Re-uploading the same Excel skips events that already exist (same <code className="bg-blue-100 px-1 rounded text-xs">eventTitle</code> + <code className="bg-blue-100 px-1 rounded text-xs">startDate</code>). A missing venue still counts as the same event. Same title on a different year, or the same day at a different named venue, is still imported.</p>
          </div>
        </div>

        {/* Upload Section */}
        <div className="mb-10 p-6 bg-green-50 rounded-lg border border-green-200">
          <h2 className="text-xl font-semibold text-green-800 mb-3">📤 Step 2: Upload Your File</h2>
          <p className="text-green-700 mb-4">
            Upload your filled file. Supports CSV, TSV, Excel (.xlsx, .xls) formats.
          </p>
          
          <div className="space-y-4">
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
              <input
                type="file"
                id="file-upload"
                accept=".csv,.tsv,.xlsx,.xls,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <label htmlFor="file-upload" className="cursor-pointer">
                <svg className="w-12 h-12 mx-auto text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="text-gray-700 mb-2">
                  <span className="font-medium">Click to upload</span> or drag and drop
                </p>
                <p className="text-gray-500 text-sm">CSV, TSV, or Excel files (max 10MB)</p>
              </label>
            </div>

            {file && (
              <div className="flex items-center justify-between p-4 bg-gray-100 rounded-lg">
                <div className="flex items-center gap-3">
                  <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <div>
                    <p className="font-medium">{file.name}</p>
                    <p className="text-sm text-gray-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setFile(null);
                    setMessage('');
                    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
                    if (fileInput) fileInput.value = '';
                  }}
                  className="text-red-600 hover:text-red-800"
                >
                  Remove
                </button>
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={!file || loading}
              className={`w-full py-3 px-4 rounded-lg font-medium text-white transition duration-200 ${
                !file || loading
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-green-600 hover:bg-green-700'
              }`}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Uploading Events...
                </span>
              ) : (
                'Upload and Import Events'
              )}
            </button>
          </div>
        </div>

        {jobProgress && loading && (
          <div className="mb-6 p-4 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-900 text-sm">
            <p className="font-medium">Server import: {jobProgress.status}</p>
            <p>
              Rows {jobProgress.processed} / {jobProgress.total}
            </p>
            <div className="mt-2 h-2 bg-indigo-100 rounded overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{
                  width: `${jobProgress.total ? Math.min(100, (jobProgress.processed / jobProgress.total) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Status Message */}
        {message && (
          <div className={`p-4 rounded-lg mb-6 ${
            message.includes('✅') || message.includes('📥') 
              ? 'bg-green-50 text-green-800 border border-green-200' 
              : message.includes('❌')
              ? 'bg-red-50 text-red-800 border border-red-200'
              : 'bg-blue-50 text-blue-800 border border-blue-200'
          }`}>
            <div className="flex items-center gap-3">
              {message.includes('✅') && (
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              )}
              {message.includes('❌') && (
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              )}
              <span>{message}</span>
            </div>
          </div>
        )}

        {/* Results Display */}
        {result && (
          <div className="space-y-6">
            {/* Successfully Imported Events */}
            {result.imported.length > 0 && (
              <div className="bg-green-50 rounded-lg border border-green-200 p-6">
                <h3 className="text-lg font-semibold text-green-800 mb-3 flex items-center gap-2">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  Successfully Imported Events ({result.imported.length})
                </h3>
                <div className="bg-white rounded border border-green-100 overflow-hidden">
                  <ul className="divide-y divide-green-100 max-h-60 overflow-y-auto">
                    {result.imported.map((event, index) => (
                      <li key={index} className="px-4 py-3 hover:bg-green-50 flex items-center gap-3">
                        <span className="w-6 h-6 flex items-center justify-center bg-green-100 text-green-800 rounded-full text-sm">
                          {index + 1}
                        </span>
                        <span>{event}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {result.skippedDuplicates && result.skippedDuplicates.length > 0 && (
              <div className="bg-amber-50 rounded-lg border border-amber-200 p-6">
                <h3 className="text-lg font-semibold text-amber-800 mb-3">
                  Skipped duplicates ({result.skippedDuplicates.length})
                </h3>
                <p className="text-sm text-amber-700 mb-3">
                  These rows were not created because the same event title, start date, and venue already exist in the file or database.
                </p>
                <div className="bg-white rounded border border-amber-100 overflow-hidden">
                  <ul className="divide-y divide-amber-100 max-h-60 overflow-y-auto">
                    {result.skippedDuplicates.map((line, index) => (
                      <li key={index} className="px-4 py-3 hover:bg-amber-50 text-sm text-amber-900">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Errors Display */}
            {result.errors && result.errors.length > 0 && (
              <div className="bg-red-50 rounded-lg border border-red-200 p-6">
                <h3 className="text-lg font-semibold text-red-800 mb-3 flex items-center gap-2">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  Import Errors ({result.errors.length})
                </h3>
                <div className="bg-white rounded border border-red-100 overflow-hidden">
                  <ul className="divide-y divide-red-100 max-h-60 overflow-y-auto">
                    {result.errors.map((error, index) => (
                      <li key={index} className="px-4 py-3 hover:bg-red-50 text-sm">
                        <span className="font-medium text-red-700">{error}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Help Information */}
        <div className="mt-10 p-6 bg-gray-50 rounded-lg border border-gray-200">
          <h3 className="text-lg font-semibold text-gray-800 mb-3">📋 Import Guidelines</h3>
          <ul className="space-y-2 text-gray-600">
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Minimum fields:</strong> eventTitle, startDate, endDate, plus organizerEmail <em>or</em> organizerName. Add venueEmail <em>or</em> venueName (or venueId) to link each event to a venue that already exists in Biz.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Multiple events for one organizer:</strong> Add multiple rows. Reuse <strong>organizerEmail</strong> (best) or the same <strong>organizerName</strong>; change <strong>eventTitle</strong>, <strong>startDate</strong>/<strong>endDate</strong>, and <strong>venueEmail</strong> or <strong>venueName</strong> per row so each event can be at a different venue.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Venues:</strong> Each identifier must match an existing venue manager in Biz (login email or <code className="bg-gray-200 px-1 rounded text-xs">venueName</code> on their profile). If no venue columns are filled, the event may import without a linked venue.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span className="font-semibold text-red-600"><strong>CRITICAL - Date Format:</strong> Format all date columns as "Text" in Excel before entering dates</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Dates value:</strong> DD-MM-YYYY (01-08-2026), YYYY-MM-DD (2026-08-01), or Excel dates like 2/6/26 (read as day/month/year)</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Times:</strong> Use HH:mm or HH:mm:ss (e.g., 10:20:00 / 18:20:00). If blank, 10:00–18:00 is applied. Times use Asia/Kolkata unless you set a timezone column.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Duplicate protection:</strong> Import skips a row when <strong>eventTitle</strong> and <strong>startDate</strong> (calendar day) already exist in Biz, even if venue was blank on the first import. Re-uploading the same Excel will not create the events again. A later yearly edition (different start date) or the same show at another named venue is still allowed.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Auto fields:</strong> event slug and subtitle are automatically generated from title</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-600 mt-1">•</span>
              <span><strong>Images:</strong> optional <code className="bg-gray-200 px-1 rounded text-xs">images</code> column — comma-separated image URLs for event banners</span>
            </li>
          </ul>

          <div className="mt-4 p-4 bg-slate-100 border border-slate-200 rounded text-sm text-slate-700">
            <strong>Backend import:</strong> Files are parsed and events are created on the Biz API server (not in the browser).
            Format date columns as Text in Excel to avoid odd Excel serial dates. New organizers receive a thank-you email with an
            optional &quot;Set your password&quot; link when <code className="bg-slate-200 px-1 rounded">EMAIL_USER</code> /{' '}
            <code className="bg-slate-200 px-1 rounded">EMAIL_PASS</code> are set on the backend.
          </div>
        </div>
      </div>
    </div>
  );
}
