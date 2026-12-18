import React, { useEffect, useState } from 'react';
import { Download, Eye, FileText, ShieldCheck, Upload, User, X } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { Member, MemberDocType } from '../types/bachat';

export const MemberAvatar: React.FC<{
  photoDocId?: string;
  name: string;
  sizeClass?: string;
}> = ({ photoDocId, name, sizeClass = 'w-10 h-10' }) => {
  const { fetchMemberDocumentUrl } = useBachat();
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (!photoDocId) {
      setImgUrl(null);
      return;
    }
    fetchMemberDocumentUrl(photoDocId, false)
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.url);
          return;
        }
        createdUrl = res.url;
        setImgUrl(res.url);
      })
      .catch(() => {
        if (active) setImgUrl(null);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [photoDocId, fetchMemberDocumentUrl]);

  if (imgUrl) {
    return (
      <img
        src={imgUrl}
        alt={name}
        className={`${sizeClass} rounded-full object-cover border border-emerald-200 dark:border-emerald-800 shrink-0`}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div
      className={`${sizeClass} rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center font-bold text-xs shrink-0`}
    >
      {initials || <User className="w-4 h-4" />}
    </div>
  );
};

export const MemberKycPanel: React.FC<{
  member: Member;
  allowUpload?: boolean;
  onClose?: () => void;
}> = ({ member, allowUpload = false, onClose }) => {
  const { memberDocuments, fetchMemberDocumentUrl, uploadMemberDocument } = useBachat();
  const { t } = usePreferences();

  const [preview, setPreview] = useState<{
    docType: MemberDocType;
    fileName: string;
    url: string;
    mimeType: string;
  } | null>(null);
  const [busyType, setBusyType] = useState<MemberDocType | null>(null);
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const docsForMember = memberDocuments.filter((d) => d.memberId === member.id);

  const docRows: Array<{
    type: MemberDocType;
    label: string;
    accept: string;
    hint: string;
  }> = [
    {
      type: 'passport_photo',
      label: t('पासपोर्ट साइज फोटो (Passport Photo)', 'Passport Size Photograph'),
      accept: '.jpg,.jpeg,.png,image/jpeg,image/png',
      hint: t('फक्त JPG, JPEG, PNG (प्रोफाइल फोटो म्हणून वापरले जाते)', 'JPG, JPEG, PNG (used as profile picture)'),
    },
    {
      type: 'aadhaar',
      label: t('आधार कार्ड (Aadhaar Card)', 'Aadhaar Card'),
      accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
      hint: member.aadhaarMasked
        ? `${t('मास्क्ड क्रमांक:', 'Masked Aadhaar:')} ${member.aadhaarMasked}`
        : t('PDF, JPG, JPEG, PNG (क्रमांक सुरक्षित मास्क्ड स्वरूपात)', 'PDF, JPG, JPEG, PNG (number auto-masked)'),
    },
    {
      type: 'pan',
      label: t('पॅन कार्ड (PAN Card)', 'PAN Card'),
      accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
      hint: t('PDF, JPG, JPEG, PNG (कमाल ५ MB)', 'PDF, JPG, JPEG, PNG (max 5 MB)'),
    },
    {
      type: 'bank_passbook',
      label: t('बँक पासबुक (Bank Passbook)', 'Bank Passbook'),
      accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
      hint: t('PDF, JPG, JPEG, PNG (कमाल ५ MB)', 'PDF, JPG, JPEG, PNG (max 5 MB)'),
    },
  ];

  const handleView = async (docId: string, docType: MemberDocType, fileName: string) => {
    setFeedback(null);
    try {
      const res = await fetchMemberDocumentUrl(docId, false);
      if (preview?.url) URL.revokeObjectURL(preview.url);
      setPreview({ docType, fileName, url: res.url, mimeType: res.mimeType });
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('कागदपत्र उघडता आले नाही.', 'Failed to open document.'));
    }
  };

  const handleDownload = async (docId: string, fileName: string) => {
    setFeedback(null);
    try {
      const res = await fetchMemberDocumentUrl(docId, true);
      const a = document.createElement('a');
      a.href = res.url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 1000);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('डाउनलोड अयशस्वी झाले.', 'Download failed.'));
    }
  };

  const handleUpload = async (docType: MemberDocType, file: File | null) => {
    if (!file) return;
    setBusyType(docType);
    setFeedback(null);
    try {
      await uploadMemberDocument({
        memberId: member.id,
        docType,
        file,
        aadhaarNumber: docType === 'aadhaar' ? aadhaarInput : undefined,
      });
      setFeedback(t('कागदपत्र खाजगी व्हॉल्टमध्ये सुरक्षित जतन झाले.', 'Document saved securely in private vault.'));
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('अपलोड अयशस्वी झाले.', 'Upload failed.'));
    } finally {
      setBusyType(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MemberAvatar photoDocId={member.photoDocId} name={member.fullName} sizeClass="w-12 h-12" />
          <div>
            <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {member.fullName} ({member.memberCode})
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {t(
                'खाजगी केवायसी दस्तऐवज — सर्व प्रवेश नोंदी ऑडिट लॉगमध्ये जतन होतात',
                'Private KYC Vault — All document views & downloads are logged'
              )}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {docRows.map((row) => {
          const docRec = docsForMember.find((d) => d.docType === row.type);
          return (
            <div
              key={row.type}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{row.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{row.hint}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                    docRec
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {docRec ? t('अपलोड केलेले', 'Uploaded') : t('प्रलंबित', 'Missing')}
                </span>
              </div>

              {docRec && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate max-w-[160px]">
                    <FileText className="w-3.5 h-3.5 inline mr-1" />
                    {docRec.fileName}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleView(docRec.id, row.type, docRec.fileName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {t('पहा', 'View')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(docRec.id, docRec.fileName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t('डाउनलोड', 'Save')}
                    </button>
                  </div>
                </div>
              )}

              {allowUpload && (
                <div className="pt-1 space-y-1.5">
                  {row.type === 'aadhaar' && (
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      value={aadhaarInput}
                      onChange={(e) => setAadhaarInput(e.target.value)}
                      placeholder={t('आधार क्र. (अंतिम ४ अंक मास्क्ड राहतील)', 'Aadhaar No. (auto-masked)')}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded text-xs font-mono"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {busyType === row.type
                      ? t('अपलोड सुरू...', 'Uploading...')
                      : docRec
                        ? t('फाइल बदला', 'Replace File')
                        : t('फाइल अपलोड करा', 'Upload File')}
                    <input
                      type="file"
                      accept={row.accept}
                      className="hidden"
                      disabled={busyType !== null}
                      onChange={(e) => handleUpload(row.type, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-100/70 dark:bg-slate-950 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-800 dark:text-slate-200">{preview.fileName}</span>
            <button
              onClick={() => {
                URL.revokeObjectURL(preview.url);
                setPreview(null);
              }}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
            >
              {t('प्रिव्ह्यू बंद करा', 'Close Preview')}
            </button>
          </div>
          {preview.mimeType === 'application/pdf' ? (
            <iframe
              src={preview.url}
              title={preview.fileName}
              className="w-full h-80 rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
            />
          ) : (
            <img
              src={preview.url}
              alt={preview.fileName}
              className="max-h-80 mx-auto rounded-lg border border-slate-200 dark:border-slate-800 object-contain"
            />
          )}
        </div>
      )}
    </div>
  );
};
