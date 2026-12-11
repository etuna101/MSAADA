import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Clock, HeartHandshake, Users } from 'lucide-react';
import type { DailyStatsRow } from '@msaada/shared';
import { supabase } from '../lib/supabase.js';
import { Card, EmptyState, LoadingSkeleton } from '../components/ui.js';

export function InsightsPage() {
  const statsQuery = useQuery({
    queryKey: ['daily_stats'],
    queryFn: async () => {
      const res = await supabase
        .from('daily_stats')
        .select('*')
        .order('date', { ascending: false })
        .limit(30)
        .returns<DailyStatsRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const summary = useMemo(() => {
    const rows = statsQuery.data ?? [];
    let newUsers = 0;
    let referralRequests = 0;
    let referralCompleted = 0;
    const topicTotals: Record<string, number> = {};
    const responseMedians: number[] = [];

    for (const r of rows) {
      newUsers += r.new_users;
      referralRequests += r.referral_requests;
      referralCompleted += r.referral_completed;
      if (typeof r.median_first_response_seconds === 'number') {
        responseMedians.push(r.median_first_response_seconds);
      }
      for (const [k, v] of Object.entries(r.info_views ?? {})) {
        topicTotals[k] = (topicTotals[k] ?? 0) + v;
      }
    }

    const completionRate =
      referralRequests > 0 ? Math.round((referralCompleted / referralRequests) * 100) : 0;

    const avgMedianSec =
      responseMedians.length > 0
        ? Math.round(responseMedians.reduce((a, b) => a + b, 0) / responseMedians.length)
        : null;

    const sortedTopics = Object.entries(topicTotals).sort((a, b) => b[1] - a[1]);
    const maxTopicViews = sortedTopics[0]?.[1] ?? 1;
    const chronological = [...rows].reverse();
    const maxDailyUsers = Math.max(1, ...chronological.map((r) => r.new_users));

    return {
      newUsers,
      referralRequests,
      referralCompleted,
      completionRate,
      avgMedianSec,
      sortedTopics,
      maxTopicViews,
      chronological,
      maxDailyUsers,
    };
  }, [statsQuery.data]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Insights</h1>
        <p className="text-sm text-muted">
          Aggregate, non-identifying service metrics over the last 30 days. Individual user chats
          are never included here.
        </p>
      </div>

      {statsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : statsQuery.isError ? (
        <Card className="p-6">
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="Could not load insights"
            description="Please check your permissions or try refreshing."
          />
        </Card>
      ) : (statsQuery.data?.length ?? 0) === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="No aggregate statistics yet"
            description="Counts will appear here as users interact with the WhatsApp bot or request a counsellor."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase">New users (30d)</span>
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-ink">{summary.newUsers}</p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase">Referral requests</span>
                <HeartHandshake className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-ink">{summary.referralRequests}</p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase">Completion rate</span>
                <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-ink">{summary.completionRate}%</p>
              <p className="mt-1 text-xs text-muted">
                {summary.referralCompleted} completed of {summary.referralRequests}
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase">Median response</span>
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-ink">
                {summary.avgMedianSec !== null ? `${Math.round(summary.avgMedianSec / 60)}m` : '—'}
              </p>
              <p className="mt-1 text-xs text-muted">Target: under 15m during service hours</p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* New users per day chart */}
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-ink">New users per day</h2>
              <div className="flex h-44 items-end gap-1.5 border-b border-border pb-2">
                {summary.chronological.map((day) => {
                  const pct = Math.max(
                    6,
                    Math.round((day.new_users / summary.maxDailyUsers) * 100),
                  );
                  return (
                    <div
                      key={day.date}
                      className="group flex flex-1 flex-col items-center justify-end gap-1"
                      title={`${day.date}: ${day.new_users} new users`}
                    >
                      <div
                        className="w-full rounded-t bg-primary/80 transition-all group-hover:bg-primary"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted">
                <span>{summary.chronological[0]?.date ?? ''}</span>
                <span>{summary.chronological[summary.chronological.length - 1]?.date ?? ''}</span>
              </div>
            </Card>

            {/* Topic popularity */}
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-ink">Topic popularity</h2>
              {summary.sortedTopics.length === 0 ? (
                <p className="text-sm text-muted">No topic views recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {summary.sortedTopics.map(([topicKey, count]) => {
                    const widthPct = Math.round((count / summary.maxTopicViews) * 100);
                    return (
                      <div key={topicKey}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="font-medium capitalize text-ink">
                            {topicKey.replace(/_/g, ' ')}
                          </span>
                          <span className="text-muted">{count} views</span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}



fbffdfdfffbfbfbfbfbfbfbfbffbfffffbfbfbdfbfbfbfbfbbfbfbbbbeegegrgggggggehrjjkyyyyyyyyyyyyyykyyryhrddrrhrhrhrhrhhrhdrhrhrhrhrhrhqdqewwwwwwwwttthwwwestkktkulir4jmyi,<yo className="o uo 8o8o87o787887778o788 8 89yp yp p">rw
3wb4b4464664nn65545454545454545454545445y4h554jtmtimyg,8o.u,ui..463s4s463s6666466h5n65fnnnnnnnnnnnnnnnnnnnn6u6uy7uuuuuuu5uun5n6u56,i5,i,78.o8.87p00[[a5g5a5hs
5h3h55h5633h3g6y466636g36363wj36j6j3j3j3h363663h6wh666666666666666666666jj646747</yo>
tb4y4y4y334y34t34tw43t34t443t34t44t3434yb465nj6m6jm7j76mi76i.i,78o,8ororr,r,rm8,,rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr,mm,m8,,m8o8motmttt88ommmomm8o8mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmo8o8oo8o8o8ooooooooooo8o78o78o7878787878787878787878787878787878787878ooooooooooooooooooooooooooooooooooooooooooooooo787878787878787878787878lo778tooooooooot2525g5ff5f5f555fhjhu6kt6o6oll7ololoto7;olo78lollooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooloooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooolkkl8o7878787878l;78tt34g5gs3ggtg444444444444yyh4jjjjjjju6k68k
h46hhhyhyhd5jufuffjkkjjju6fukft7777777ik7yl8olo877luilllllllllll;eyyjss3sjjjjjjjjjjj3jjjjjjjjjjjjjjjjj6j5yyyyyyj54j4j547474j4uuuuuuuuuuuuuuuuuuuuuuuuuuuuuujjjjjjjjjjjjjj7j755k6k65u6k5555555555555555555k56u566k5757k566756k7567656kk56k5756k56kk67k56k56k7
tt33333ttt44444yh4dy5y6e4yy4yhyh33333333333333333333333333333333333333333333333333hh4g45yhhujujjjjujj6uj6u6u5