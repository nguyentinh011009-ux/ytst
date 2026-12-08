import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, Info, CheckCircle2 } from 'lucide-react';
import { mindCareApi, type ConsentPolicyPayload } from '../../services/api';
import { useAuth } from '../../auth/AuthContext';

export function PrivacyPage() {
  const { session, refreshSession } = useAuth();
  const [policyData, setPolicyData] = useState<ConsentPolicyPayload | null>(null);
  const [aiSupport, setAiSupport] = useState(true);
  const [handoff, setHandoff] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mindCareApi
      .getConsentPolicy()
      .then((res) => setPolicyData(res))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (session?.consentRecord?.purposes) {
      setAiSupport(session.consentRecord.purposes.aiInitialSupport);
      setHandoff(session.consentRecord.purposes.specialistHandoff);
    }
  }, [session?.consentRecord]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await mindCareApi.submitConsent({
        psychologicalDataProcessing: true,
        aiInitialSupport: aiSupport,
        specialistHandoff: handoff
      });
      await refreshSession();
      setSavedNotice('Đã cập nhật tùy chọn đồng ý xử lý dữ liệu của bạn.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cập nhật.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-slate-900">
        Quyền riêng tư &amp; cơ chế xóa dữ liệu
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Thông tin minh bạch về cách {policyData?.policy.title || 'Chuyên trang Tâm lý học đường - Trường THPT Võ Thị Sáu (Bà Rịa - Vũng Tàu)'} bảo vệ dữ liệu tâm lý học sinh, giới hạn kỹ thuật và ngoại lệ an toàn tính mạng.
      </p>

      {policyData && (
        <div className="yts-form-card mt-6 space-y-4 p-6">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              {policyData.policy.title}
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Phiên bản {policyData.policy.version}
            </span>
          </div>

          <div className="space-y-3 text-sm leading-relaxed text-slate-700">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <div>
                <strong className="text-slate-900">Lưu trữ tạm & quy trình xóa 9 bước: </strong>
                {policyData.policy.retentionNotice}
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <div>
                <strong className="text-slate-900">Luồng dữ liệu qua AI: </strong>
                {policyData.policy.aiDataFlowNotice}
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div>
                <strong className="text-slate-900">Giới hạn sao lưu đám mây (trung thực kỹ thuật): </strong>
                {policyData.policy.backupLimitationNotice}
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <strong className="text-slate-900">Ngoại lệ an toàn tính mạng: </strong>
                {policyData.policy.emergencyExceptionNotice}
              </div>
            </div>
          </div>
        </div>
      )}

      {session?.role === 'STUDENT' && (
        <form
          onSubmit={handleSave}
          className="mt-6 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <h2 className="font-display text-base font-semibold text-slate-900">
            Tùy chọn đồng ý của tài khoản học sinh
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Mã ẩn danh phiên học sinh: <span className="font-mono">{session.studentPseudoId}</span>
          </p>

          <div className="mt-4 space-y-3">
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <input
                type="checkbox"
                checked={aiSupport}
                onChange={(e) => setAiSupport(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="block font-medium text-slate-900">
                  Hỗ trợ lắng nghe ban đầu qua AI
                </strong>
                <span className="text-xs text-slate-600">
                  Cho phép gửi nội dung đã tách PII tới máy chủ AI Gemini để gợi ý bài viết và hỗ trợ ban đầu.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <input
                type="checkbox"
                checked={handoff}
                onChange={(e) => setHandoff(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="block font-medium text-slate-900">
                  Kết nối chuyên viên tư vấn 1-1 & phiếu hỗ trợ
                </strong>
                <span className="text-xs text-slate-600">
                  Cho phép chuyên viên tâm lý được phân công đọc và trao đổi trong phạm vi phiên/phiếu đang mở.
                </span>
              </span>
            </label>
          </div>

          {error && (
            <p className="mt-3 text-sm text-rose-700">{error}</p>
          )}
          {savedNotice && (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              <span>{savedNotice}</span>
            </p>
          )}

          <div className="mt-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-sky-700 px-5 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Lưu tùy chọn quyền riêng tư'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
