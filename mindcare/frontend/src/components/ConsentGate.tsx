import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, Info, AlertCircle } from 'lucide-react';
import { mindCareApi, type ConsentPolicyPayload } from '../services/api';
import { useAuth } from '../auth/AuthContext';

interface ConsentGateProps {
  requirePurpose?: 'aiInitialSupport' | 'specialistHandoff';
  children: React.ReactNode;
}

export function ConsentGate({ requirePurpose, children }: ConsentGateProps) {
  const { session, refreshSession } = useAuth();
  const [policyData, setPolicyData] = useState<ConsentPolicyPayload | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [psychologicalDataProcessing, setPsychologicalDataProcessing] = useState(true);
  const [aiInitialSupport, setAiInitialSupport] = useState(true);
  const [specialistHandoff, setSpecialistHandoff] = useState(true);

  const missingBaseConsent = Boolean(session?.role === 'STUDENT' && session.consentRequired);
  const missingSpecificPurpose = Boolean(
    session?.role === 'STUDENT' &&
      !session.consentRequired &&
      requirePurpose &&
      !session.consentRecord?.purposes?.[requirePurpose]
  );

  const shouldGate = missingBaseConsent || missingSpecificPurpose;

  useEffect(() => {
    if (!shouldGate) return;
    let active = true;
    setLoadingPolicy(true);
    mindCareApi
      .getConsentPolicy()
      .then((data) => {
        if (!active) return;
        setPolicyData(data);
        if (session?.consentRecord?.purposes) {
          setPsychologicalDataProcessing(true);
          setAiInitialSupport(
            requirePurpose === 'aiInitialSupport'
              ? true
              : session.consentRecord.purposes.aiInitialSupport
          );
          setSpecialistHandoff(
            requirePurpose === 'specialistHandoff'
              ? true
              : session.consentRecord.purposes.specialistHandoff
          );
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không thể tải điều khoản đồng ý.');
      })
      .finally(() => {
        if (active) setLoadingPolicy(false);
      });

    return () => {
      active = false;
    };
  }, [shouldGate, requirePurpose, session?.consentRecord]);

  if (!session || session.role !== 'STUDENT' || !shouldGate) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psychologicalDataProcessing) {
      setError('Bạn cần chọn mục xử lý dữ liệu tâm lý tạm thời để tiếp tục.');
      return;
    }
    if (requirePurpose === 'aiInitialSupport' && !aiInitialSupport) {
      setError('Trang này cần bạn bật đồng ý mục Hỗ trợ ban đầu qua AI.');
      return;
    }
    if (requirePurpose === 'specialistHandoff' && !specialistHandoff) {
      setError('Trang này cần bạn bật đồng ý mục Kết nối chuyên viên tư vấn.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await mindCareApi.submitConsent({
        psychologicalDataProcessing: true,
        aiInitialSupport,
        specialistHandoff
      });
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu xác nhận đồng ý.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-xs text-slate-500 tabular-nums">
              Điều khoản đồng ý dữ liệu tâm lý · Phiên bản {policyData?.policy.version || session.currentConsentVersion}
            </p>
            <h1 className="mt-1 font-display text-xl font-semibold text-slate-900">
              {policyData?.policy.title || 'Đồng ý xử lý dữ liệu hỗ trợ tâm lý học đường'}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          {missingSpecificPurpose
            ? 'Tài khoản học sinh của bạn đã xác nhận điều khoản chung, nhưng hiện chưa bật quyền cho tính năng này. Bạn có thể cập nhật đồng ý cụ thể bên dưới.'
            : 'Việc đăng nhập cổng Y tế số không đồng nghĩa với việc tự động đồng ý chia sẻ dữ liệu tâm lý. Vui lòng đọc kỹ cách Chuyên trang Tâm lý học đường bảo vệ thông tin trước khi bắt đầu.'}
        </p>

        {loadingPolicy ? (
          <div className="mt-6 space-y-3">
            <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : (
          policyData && (
            <div className="mt-6 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                <div>
                  <span className="font-medium text-slate-900">Mã hóa tạm thời & cơ chế xóa khi kết thúc: </span>
                  {policyData.policy.retentionNotice}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <div>
                  <span className="font-medium text-slate-900">Về hỗ trợ ban đầu qua AI: </span>
                  {policyData.policy.aiDataFlowNotice}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <span className="font-medium text-slate-900">Giới hạn sao lưu hạ tầng: </span>
                  {policyData.policy.backupLimitationNotice}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <span className="font-medium text-slate-900">Ngoại lệ an toàn tính mạng: </span>
                  {policyData.policy.emergencyExceptionNotice}
                </div>
              </div>
            </div>
          )
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={psychologicalDataProcessing}
              onChange={(e) => setPsychologicalDataProcessing(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span className="text-sm">
              <strong className="block font-medium text-slate-900">
                1. Xử lý dữ liệu trao đổi tâm lý tạm thời (Bắt buộc)
              </strong>
              <span className="text-slate-600">
                Cho phép Chuyên trang Tâm lý học đường mã hóa tạm thời nội dung trao đổi trong phiên/phiếu và xóa nội dung cùng khóa phiên ngay khi kết thúc.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={aiInitialSupport}
              onChange={(e) => setAiInitialSupport(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span className="text-sm">
              <strong className="block font-medium text-slate-900">
                2. Hỗ trợ lắng nghe ban đầu qua AI (Tùy chọn)
              </strong>
              <span className="text-slate-600">
                Cho phép gửi nội dung đã tách thông tin định danh cá nhân tới máy chủ AI để gợi ý bài viết và lắng nghe ban đầu.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={specialistHandoff}
              onChange={(e) => setSpecialistHandoff(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span className="text-sm">
              <strong className="block font-medium text-slate-900">
                3. Kết nối chuyên viên tư vấn & gửi phiếu hỗ trợ (Tùy chọn)
              </strong>
              <span className="text-slate-600">
                Cho phép chuyên viên tâm lý được phân công tiếp nhận và trao đổi trực tiếp với bạn qua phiên 1-1 hoặc phiếu hỗ trợ.
              </span>
            </span>
          </label>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">
              Bạn có thể thay đổi các tùy chọn này bất cứ lúc nào tại mục Quyền riêng tư.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-sky-800 disabled:opacity-50"
            >
              {submitting ? 'Đang lưu xác nhận...' : 'Tôi đã đọc và xác nhận'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
