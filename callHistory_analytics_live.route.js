// Enhanced API endpoint with comprehensive analytics
const express = require("express");
const { CallHistory } = require("../models/call_history_model");
const router = express.Router();

router.get("/realtime/live-metrics", async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const lastWeekStart = new Date(
      todayStart.getTime() - 7 * 24 * 60 * 60 * 1000
    );
    const last30Days = new Date(
      todayStart.getTime() - 30 * 24 * 60 * 60 * 1000
    );
    const lastHour = new Date(now.getTime() - 60 * 60 * 1000);
    const last15Min = new Date(now.getTime() - 15 * 60 * 1000);

    const comprehensiveMetrics = await CallHistory.aggregate([
      {
        $facet: {
          // Current day comprehensive stats
          todayStats: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
                call_status: {
                  $in: ["accepted", "rejected", "missed", "ongoing"],
                },
              },
            },
            {
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                acceptedCalls: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0],
                  },
                },
                rejectedCalls: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "rejected"] }, 1, 0],
                  },
                },
                missedCalls: {
                  $sum: { $cond: [{ $eq: ["$call_status", "missed"] }, 1, 0] },
                },
                ongoingCalls: {
                  $sum: { $cond: [{ $eq: ["$call_status", "ongoing"] }, 1, 0] },
                },
                totalRevenue: {
                  $sum: {
                    $cond: [
                      { $eq: ["$billing_status", "completed"] },
                      "$call_charged",
                      0,
                    ],
                  },
                },
                uniqueUsers: { $addToSet: "$user_id" },
                uniqueProfessionals: { $addToSet: "$professional_id" },
                totalCallDuration: { $sum: "$call_duration" },
                avgCallDuration: { $avg: "$call_duration" },
                maxCallDuration: { $max: "$call_duration" },
                minCallDuration: { $min: "$call_duration" },
                totalWaitTime: { $sum: "$wait_time" },
                avgWaitTime: { $avg: "$wait_time" },
              },
            },
          ],

          // Yesterday comparison stats
          yesterdayStats: [
            {
              $match: {
                call_recieved_at: { $gte: yesterdayStart, $lt: todayStart },
                call_status: { $in: ["accepted", "rejected", "missed"] },
              },
            },
            {
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                acceptedCalls: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0],
                  },
                },
                totalRevenue: {
                  $sum: {
                    $cond: [
                      { $eq: ["$billing_status", "completed"] },
                      "$call_charged",
                      0,
                    ],
                  },
                },
                uniqueUsers: { $addToSet: "$user_id" },
                avgCallDuration: { $avg: "$call_duration" },
                avgWaitTime: { $avg: "$wait_time" },
              },
            },
          ],

          // Last week stats for weekly trends
          weekStats: [
            {
              $match: {
                call_recieved_at: { $gte: lastWeekStart },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: { $dayOfWeek: "$call_recieved_at" },
                dailyCalls: { $sum: 1 },
                dailyRevenue: { $sum: "$call_charged" },
                day: { $first: { $dayOfWeek: "$call_recieved_at" } },
              },
            },
            { $sort: { _id: 1 } },
          ],

          // Hourly breakdown for today
          hourlyBreakdown: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                hourlyCalls: { $sum: 1 },
                hourlyRevenue: { $sum: "$call_charged" },
                hour: { $first: { $hour: "$call_recieved_at" } },
              },
            },
            { $sort: { _id: 1 } },
          ],

          // Recent activity (last hour)
          recentActivity: [
            {
              $match: {
                call_recieved_at: { $gte: lastHour },
              },
            },
            {
              $group: {
                _id: null,
                callsLastHour: { $sum: 1 },
                revenueLastHour: {
                  $sum: {
                    $cond: [
                      { $eq: ["$billing_status", "completed"] },
                      "$call_charged",
                      0,
                    ],
                  },
                },
                acceptedLastHour: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0],
                  },
                },
              },
            },
          ],

          // Super recent activity (last 15 minutes)
          superRecentActivity: [
            {
              $match: {
                call_recieved_at: { $gte: last15Min },
              },
            },
            {
              $group: {
                _id: null,
                callsLast15Min: { $sum: 1 },
                revenueLast15Min: {
                  $sum: {
                    $cond: [
                      { $eq: ["$billing_status", "completed"] },
                      "$call_charged",
                      0,
                    ],
                  },
                },
              },
            },
          ],

          // Professional performance analytics
          professionalPerformance: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: "$professional_id",
                callsHandled: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                avgCallDuration: { $avg: "$call_duration" },
                totalDuration: { $sum: "$call_duration" },
              },
            },
            {
              $project: {
                professionalId: "$_id",
                callsHandled: 1,
                totalRevenue: 1,
                avgCallDuration: 1,
                totalDuration: 1,
                revenuePerCall: {
                  $divide: ["$totalRevenue", { $max: ["$callsHandled", 1] }],
                },
              },
            },
            { $sort: { totalRevenue: -1 } },
            { $limit: 10 },
          ],

          // User behavior analytics
          userAnalytics: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
              },
            },
            {
              $group: {
                _id: "$user_id",
                totalCalls: { $sum: 1 },
                acceptedCalls: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0],
                  },
                },
                totalSpent: {
                  $sum: {
                    $cond: [
                      { $eq: ["$billing_status", "completed"] },
                      "$call_charged",
                      0,
                    ],
                  },
                },
              },
            },
            {
              $project: {
                userId: "$_id",
                totalCalls: 1,
                acceptedCalls: 1,
                totalSpent: 1,
                acceptanceRate: {
                  $multiply: [
                    {
                      $divide: ["$acceptedCalls", { $max: ["$totalCalls", 1] }],
                    },
                    100,
                  ],
                },
              },
            },
          ],

          // Call status distribution
          callStatusDistribution: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
              },
            },
            {
              $group: {
                _id: "$call_status",
                count: { $sum: 1 },
              },
            },
          ],

          // Revenue by hour for performance insights
          revenueByHour: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
                call_status: "accepted",
                billing_status: "completed",
              },
            },
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                revenue: { $sum: "$call_charged" },
                calls: { $sum: 1 },
                hour: { $first: { $hour: "$call_recieved_at" } },
              },
            },
            { $sort: { _id: 1 } },
          ],

          // Monthly trend (last 30 days)
          monthlyTrend: [
            {
              $match: {
                call_recieved_at: { $gte: last30Days },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: {
                  year: { $year: "$call_recieved_at" },
                  month: { $month: "$call_recieved_at" },
                  day: { $dayOfMonth: "$call_recieved_at" },
                },
                dailyCalls: { $sum: 1 },
                dailyRevenue: { $sum: "$call_charged" },
                date: {
                  $first: {
                    $dateToString: {
                      format: "%Y-%m-%d",
                      date: "$call_recieved_at",
                    },
                  },
                },
              },
            },
            { $sort: { _id: 1 } },
            { $limit: 30 },
          ],
        },
      },
    ]);

    const today = comprehensiveMetrics[0].todayStats[0] || {};
    const yesterday = comprehensiveMetrics[0].yesterdayStats[0] || {};
    const lastHours = comprehensiveMetrics[0].recentActivity[0] || {};
    const superRecent = comprehensiveMetrics[0].superRecentActivity[0] || {};
    const active = comprehensiveMetrics[0].activeCalls[0] || {};
    const professionalStats =
      comprehensiveMetrics[0].professionalPerformance || [];
    const userStats = comprehensiveMetrics[0].userAnalytics || [];
    const statusDistribution =
      comprehensiveMetrics[0].callStatusDistribution || [];
    const hourlyRevenue = comprehensiveMetrics[0].revenueByHour || [];
    const monthlyData = comprehensiveMetrics[0].monthlyTrend || [];

    // Calculate advanced metrics
    const callAcceptanceRate =
      today.totalCalls > 0
        ? ((today.acceptedCalls || 0) / today.totalCalls) * 100
        : 0;

    const revenuePerCall =
      today.acceptedCalls > 0
        ? (today.totalRevenue || 0) / today.acceptedCalls
        : 0;

    const averageWaitTime = today.avgWaitTime || 0;
    const professionalUtilization =
      today.uniqueProfessionals && today.uniqueProfessionals.length > 0
        ? ((active.activeCallCount || 0) / today.uniqueProfessionals.length) *
          100
        : 0;

    // Peak hour analysis
    const peakHour = hourlyRevenue.reduce(
      (peak, current) =>
        current.revenue > (peak.revenue || 0) ? current : peak,
      {}
    );

    // Growth velocity (calls per hour trend)
    const growthVelocity =
      lastHours.callsLastHour > 0
        ? (superRecent.callsLast15Min || 0) * 4 // Project to hourly rate
        : 0;

    // Professional efficiency rankings
    const topPerformers = professionalStats.slice(0, 5).map((prof) => ({
      professionalId: prof.professionalId,
      efficiency: prof.revenuePerCall || 0,
      callsHandled: prof.callsHandled || 0,
      totalRevenue: prof.totalRevenue || 0,
      avgDuration: prof.avgCallDuration || 0,
    }));

    // User engagement insights
    const userEngagement = {
      newUsers: userStats.filter((user) => user.totalCalls === 1).length,
      repeatUsers: userStats.filter((user) => user.totalCalls > 1).length,
      highValueUsers: userStats.filter((user) => user.totalSpent > 500).length,
      avgUserSpend:
        userStats.reduce((sum, user) => sum + (user.totalSpent || 0), 0) /
        Math.max(userStats.length, 1),
    };

    // Quality indicators
    const qualityMetrics = {
      callCompletionRate:
        today.totalCalls > 0
          ? ((today.acceptedCalls || 0) / today.totalCalls) * 100
          : 0,
      avgSessionValue: revenuePerCall,
      professionalResponseTime: averageWaitTime,
      userRetentionIndicator:
        (userEngagement.repeatUsers / Math.max(userStats.length, 1)) * 100,
    };

    // Predictive insights
    const projectedDailyRevenue =
      hourlyRevenue.length > 0
        ? ((today.totalRevenue || 0) / (now.getHours() + 1)) * 24
        : 0;

    const projectedDailyCalls =
      today.totalCalls > 0 ? (today.totalCalls / (now.getHours() + 1)) * 24 : 0;

    // Alert conditions
    const alerts = [];

    if (callAcceptanceRate < 70) {
      alerts.push({
        type: "warning",
        message: "Call acceptance rate is below 70%",
        metric: "acceptance_rate",
        value: callAcceptanceRate,
      });
    }

    if (averageWaitTime > 120) {
      alerts.push({
        type: "danger",
        message: "Average wait time exceeds 2 minutes",
        metric: "wait_time",
        value: averageWaitTime,
      });
    }

    if (professionalUtilization > 90) {
      alerts.push({
        type: "warning",
        message: "Professional utilization is very high",
        metric: "utilization",
        value: professionalUtilization,
      });
    }

    if (growthVelocity > lastHours.callsLastHour * 1.5) {
      alerts.push({
        type: "info",
        message: "Call volume is accelerating rapidly",
        metric: "growth_velocity",
        value: growthVelocity,
      });
    }

    res.json({
      success: true,
      data: {
        // Core current metrics
        current: {
          totalCalls: today.totalCalls || 0,
          acceptedCalls: today.acceptedCalls || 0,
          rejectedCalls: today.rejectedCalls || 0,
          missedCalls: today.missedCalls || 0,
          totalRevenue: today.totalRevenue || 0,
          uniqueUsers: today.uniqueUsers ? today.uniqueUsers.length : 0,
          activeProfessionals: today.uniqueProfessionals
            ? today.uniqueProfessionals.length
            : 0,
          avgCallDuration: today.avgCallDuration || 0,
          maxCallDuration: today.maxCallDuration || 0,
          activeCalls: today.ongoingCalls || 0,
          avgWaitTime: averageWaitTime,
        },

        // Comparative trends
        trends: {
          callsVsYesterday: calculatePercentageChange(
            today.totalCalls || 0,
            yesterday.totalCalls || 0
          ),
          revenueVsYesterday: calculatePercentageChange(
            today.totalRevenue || 0,
            yesterday.totalRevenue || 0
          ),
          usersVsYesterday: calculatePercentageChange(
            today.uniqueUsers ? today.uniqueUsers.length : 0,
            yesterday.uniqueUsers ? yesterday.uniqueUsers.length : 0
          ),
          acceptanceRateVsYesterday: calculatePercentageChange(
            callAcceptanceRate,
            yesterday.totalCalls > 0
              ? (yesterday.acceptedCalls / yesterday.totalCalls) * 100
              : 0
          ),
          avgDurationVsYesterday: calculatePercentageChange(
            today.avgCallDuration || 0,
            yesterday.avgCallDuration || 0
          ),
          waitTimeVsYesterday: calculatePercentageChange(
            averageWaitTime,
            yesterday.avgWaitTime || 0
          ),
        },

        // Recent activity insights
        recent: {
          callsLastHour: lastHours.callsLastHour || 0,
          revenueLastHour: lastHours.revenueLastHour || 0,
          acceptedLastHour: lastHours.acceptedLastHour || 0,
          callsLast15Min: superRecent.callsLast15Min || 0,
          revenueLast15Min: superRecent.revenueLast15Min || 0,
          growthVelocity: growthVelocity,
        },

        // Advanced analytics
        analytics: {
          callAcceptanceRate: callAcceptanceRate,
          revenuePerCall: revenuePerCall,
          professionalUtilization: professionalUtilization,
          peakHour: peakHour.hour || null,
          peakHourRevenue: peakHour.revenue || 0,
          totalCallTime: today.totalCallDuration || 0,
          avgSessionValue: revenuePerCall,
          projectedDailyRevenue: projectedDailyRevenue,
          projectedDailyCalls: projectedDailyCalls,
        },

        // Performance insights
        performance: {
          topPerformers: topPerformers,
          qualityMetrics: qualityMetrics,
          userEngagement: userEngagement,
          statusDistribution: statusDistribution.map((status) => ({
            status: status._id,
            count: status.count,
            percentage: (status.count / (today.totalCalls || 1)) * 100,
          })),
        },

        // Time-series data for charts
        chartData: {
          hourlyRevenue: hourlyRevenue.map((hour) => ({
            hour: hour.hour,
            revenue: hour.revenue,
            calls: hour.calls,
            avgRevenue: hour.revenue / Math.max(hour.calls, 1),
          })),
          weeklyTrend: comprehensiveMetrics[0].weekStats.map((day) => ({
            day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day.day - 1],
            calls: day.dailyCalls,
            revenue: day.dailyRevenue,
          })),
          monthlyTrend: monthlyData.map((day) => ({
            date: day.date,
            calls: day.dailyCalls,
            revenue: day.dailyRevenue,
          })),
        },

        // System health and alerts
        systemHealth: {
          alerts: alerts,
          overallHealth:
            alerts.length === 0
              ? "excellent"
              : alerts.some((a) => a.type === "danger")
              ? "critical"
              : alerts.some((a) => a.type === "warning")
              ? "warning"
              : "good",
          responseTime: averageWaitTime,
          systemLoad: professionalUtilization,
        },

        // Business insights
        insights: {
          revenueTrend:
            today.totalRevenue > (yesterday.totalRevenue || 0)
              ? "increasing"
              : "decreasing",
          busyPeriod: peakHour.hour ? `${peakHour.hour}:00` : "No data",
          efficiency:
            revenuePerCall > 100
              ? "high"
              : revenuePerCall > 50
              ? "medium"
              : "low",
          demand:
            today.totalCalls > (yesterday.totalCalls || 0)
              ? "increasing"
              : "stable",
          userSatisfaction:
            callAcceptanceRate > 80
              ? "high"
              : callAcceptanceRate > 60
              ? "medium"
              : "low",
        },
      },
      timestamp: now.toISOString(),
      refreshInterval: 30000, // 30 seconds
      dataFreshness: "real-time",
    });
  } catch (error) {
    console.error("Live metrics error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// Helper function for percentage calculations
function calculatePercentageChange(current, previous) {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

// Additional endpoint for real-time professional status
router.get("/realtime/professional-status", async (req, res) => {
  try {
    const now = new Date();
    const last5Min = new Date(now.getTime() - 5 * 60 * 1000);

    const professionalStatus = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: { $gte: last5Min },
        },
      },
      {
        $group: {
          _id: "$professional_id",
          status: { $last: "$call_status" },
          lastActivity: { $max: "$call_recieved_at" },
          recentCalls: { $sum: 1 },
        },
      },
      {
        $project: {
          professionalId: "$_id",
          status: 1,
          lastActivity: 1,
          recentCalls: 1,
          isActive: {
            $cond: [{ $gte: ["$lastActivity", last5Min] }, true, false],
          },
        },
      },
    ]);

    res.json({
      success: true,
      data: professionalStatus,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
