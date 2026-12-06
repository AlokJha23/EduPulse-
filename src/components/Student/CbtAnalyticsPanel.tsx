import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import {
  Trophy,
  BarChart3,
  TrendingUp,
  AlertTriangle,
  Users,
  X,
  Loader2,
  Target,
} from 'lucide-react';

interface CbtAnalyticsPanelProps {
  initialTestId?: string;
}

export const CbtAnalyticsPanel: React.FC<CbtAnalyticsPanelProps> = () => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [leaderboardModal, setLeaderboardModal] = useState<any | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api.student.getCbtAnalytics();
        if (active) setData(res);
      } catch (err: any) {
        if (active) setError(err.message || 'Unable to load CBT analytics.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleOpenLeaderboard = async (testId: string) => {
    try {
      setLoadingBoard(true);
      const res = await api.student.getTestLeaderboard(testId);
      setLeaderboardModal(res);
    } catch (err: any) {
      alert(err.message || 'Unable to load leaderboard.');
    } finally {
      setLoadingBoard(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        <span>Loading CBT rank, leaderboard & topic analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 font-medium">
        {error}
      </div>
    );
  }

  const comparisons = Array.isArray(data?.test_comparisons) ? data.test_comparisons : [];
  const topics = Array.isArray(data?.topic_breakdown) ? data.topic_breakdown : [];
  const weakTopics = Array.isArray(data?.weak_topics) ? data.weak_topics : [];

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              CBT Tests Attempted
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">{data?.total_tests ?? 0}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Target className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Best Class Rank
            </span>
            <div className="text-2xl font-black text-amber-600 mt-1">
              {data?.best_rank ? `#${data.best_rank}` : '—'}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Trophy className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Average Percentile
            </span>
            <div className="text-2xl font-black text-emerald-600 mt-1">
              {data?.avg_percentile ?? 0}%ile
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Weak Topics Focus Alert */}
      {weakTopics.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider">
              Priority Revision Topics (Below 60%)
            </h4>
            <p className="text-xs text-amber-900 mt-1">
              Focus revision on:{' '}
              <strong>{weakTopics.map((w: any) => `${w.topic} (${w.percentage}%)`).join(', ')}</strong>
            </p>
          </div>
        </div>
      )}

      {/* Weak-Topic & Section Accuracy Chart */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              <span>Chapter & Section Accuracy Analysis</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sorted from weakest topics to strongest sections across your CBT submissions.
            </p>
          </div>
        </div>

        {topics.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Attempt at least one CBT mock test to unlock weak-topic analytics.
          </div>
        ) : (
          <div className="space-y-3">
            {topics.map((item: any) => {
              const barColor =
                item.status === 'weak'
                  ? 'bg-red-500'
                  : item.status === 'moderate'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              const textColor =
                item.status === 'weak'
                  ? 'text-red-700'
                  : item.status === 'moderate'
                  ? 'text-amber-700'
                  : 'text-emerald-700';

              return (
                <div key={item.topic} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{item.topic}</span>
                    <span className={`font-bold ${textColor}`}>
                      {item.percentage}% Score • {item.correct}/{item.total} Correct
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Test-Wise Rank & Topper Comparison */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" />
            <span>Test Rank & Class Topper Comparison</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare your percentage against the class average and batch topper for every test.
          </p>
        </div>

        {comparisons.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No completed CBT tests recorded yet.
          </div>
        ) : (
          <div className="space-y-4">
            {comparisons.map((t: any) => (
              <div
                key={t.test_id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{t.test_title}</h4>
                    <p className="text-xs text-slate-500">
                      {t.subject} • Score: <strong>{t.my_score}/{t.max_marks}</strong> • Rank:{' '}
                      <strong className="text-indigo-700">
                        #{t.rank} of {t.total_participants}
                      </strong>{' '}
                      • {t.percentile}%ile
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={loadingBoard}
                    onClick={() => handleOpenLeaderboard(t.test_id)}
                    className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Class Leaderboard</span>
                  </button>
                </div>

                {/* You vs Class Avg vs Topper Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Your Score</span>
                      <span className="font-bold text-indigo-700">{t.my_percentage}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${t.my_percentage}%` }} />
                    </div>
                  </div>

                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Class Average</span>
                      <span className="font-bold text-slate-700">{t.class_avg_percentage}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-slate-500 rounded-full" style={{ width: `${t.class_avg_percentage}%` }} />
                    </div>
                  </div>

                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Batch Topper</span>
                      <span className="font-bold text-emerald-700">{t.topper_percentage}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${t.topper_percentage}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Leaderboard Modal */}
      {leaderboardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[85vh] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-600" />
                  <span>{leaderboardModal.test?.title || 'Class Leaderboard'}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {leaderboardModal.participants} Participants • Topper: {leaderboardModal.topper_percentage}% • Avg:{' '}
                  {leaderboardModal.average_percentage}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLeaderboardModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Rank</th>
                    <th className="px-3 py-2 font-semibold">Student</th>
                    <th className="px-3 py-2 font-semibold">Score</th>
                    <th className="px-3 py-2 font-semibold">Accuracy</th>
                    <th className="px-3 py-2 font-semibold">Percentile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(leaderboardModal.leaderboard || []).map((row: any) => (
                    <tr
                      key={`${row.rank}-${row.student_roll}`}
                      className={row.is_me ? 'bg-indigo-50/70 font-semibold' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-2.5 font-black text-slate-900">#{row.rank}</td>
                      <td className="px-3 py-2.5">
                        <span className="text-slate-900">
                          {row.student_name} {row.is_me ? '(You)' : ''}
                        </span>
                        <span className="block text-[11px] text-slate-500">Roll #{row.student_roll}</span>
                      </td>
                      <td className="px-3 py-2.5 text-indigo-700 font-bold">
                        {row.marks_obtained}/{row.max_marks} ({row.percentage}%)
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{row.accuracy}%</td>
                      <td className="px-3 py-2.5 text-emerald-700 font-semibold">{row.percentile}%ile</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
