const express = require("express");
const { CallHistory } = require("../models/call_history_model");
const { getTodayISTCustomRange } = require("./stats_route");
const router = express.Router();

function getDateFilter(timeframe) {
  const nowUTC = new Date();
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const days = {
    "1d": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "180d": 180,
    "1y": 365,
    "2y": 365 * 2,
    "3y": 365 * 3,
    "4y": 365 * 4,
    "5y": 365 * 5,
  };

  if (days[timeframe] == 1) {
    const { startUTC, endUTC } = getTodayISTCustomRange();

    console.log("startUTC", startUTC, "endUTC", endUTC);

    const fromUTC = startUTC;
    const nowUTC = endUTC;

    return { $gte: fromUTC, $lte: nowUTC };
  }

  const daysBack = days[timeframe] || 30;

  //convert now to IST
  const nowIST = new Date(nowUTC.getTime() + IST_OFFSET_MS);

  //Get "X days ago" in UTC
  const fromIST = new Date(nowIST.getTime() - daysBack * 24 * 60 * 60 * 1000);

  // Convert fromIST back to UTC for MongoDB querying
  const fromUTC = new Date(fromIST.getTime() - IST_OFFSET_MS);

  return { $gte: fromUTC, $lte: nowUTC };
}

/**
 * GET /api/v1/analytics/professionals/missed-calls
 * Professionals who missed calls
 */
router.get("/professionals/missed-calls", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const missedCalls = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "missed",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          missedCallsCount: { $sum: 1 },
          lastMissedAt: { $max: "$call_recieved_at" },
          usersMissed: { $addToSet: "$user_name" },
        },
      },
      { $sort: { missedCallsCount: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    const totalMissedCalls = await CallHistory.countDocuments({
      call_recieved_at: dateFilter,
      call_status: "missed",
    });

    res.json({
      success: true,
      data: missedCalls.map((prof) => ({
        ...prof,
        usersMissedCount: prof.usersMissed.length,
      })),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalMissedCalls,
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/declined-calls
 * Professionals who declined calls
 */
router.get("/professionals/declined-calls", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const declinedCalls = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "decline",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          declinedCallsCount: { $sum: 1 },
          lastDeclinedAt: { $max: "$call_recieved_at" },
          declineRate: {
            $avg: {
              $cond: [{ $eq: ["$call_status", "decline"] }, 1, 0],
            },
          },
        },
      },
      { $sort: { declinedCallsCount: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: declinedCalls,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/user-declined-calls
 * Professionals where users declined calls
 */
router.get("/professionals/user-declined-calls", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const userDeclinedCalls = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "decline_by_user",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          userDeclinedCount: { $sum: 1 },
          lastUserDeclinedAt: { $max: "$call_recieved_at" },
          affectedUsers: { $addToSet: "$user_name" },
        },
      },
      { $sort: { userDeclinedCount: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: userDeclinedCalls.map((prof) => ({
        ...prof,
        affectedUsersCount: prof.affectedUsers.length,
      })),
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/ringing-status
 * Professionals with calls stuck in ringing status
 */
router.get("/professionals/ringing-status", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const ringingCalls = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "ringing",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          ringingCallsCount: { $sum: 1 },
          lastRingingAt: { $max: "$call_recieved_at" },
          avgRingingDuration: { $avg: "$call_duration" },
        },
      },
      { $sort: { ringingCallsCount: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: ringingCalls,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/activity-status
 * Active vs Inactive professionals
 */
router.get("/professionals/activity-status", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const activityStatus = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: { $in: ["accepted", "decline", "missed"] },
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          lastActivity: { $max: "$call_recieved_at" },
          avgResponseTime: { $avg: "$response_time" },
        },
      },
      {
        $addFields: {
          acceptanceRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              { $divide: ["$acceptedCalls", "$totalCalls"] },
              0,
            ],
          },
          daysSinceLastActivity: {
            $divide: [
              { $subtract: [new Date(), "$lastActivity"] },
              86400000, // ms in a day
            ],
          },
          isActive: {
            $cond: [
              {
                $lt: [
                  {
                    $divide: [
                      { $subtract: [new Date(), "$lastActivity"] },
                      86400000,
                    ],
                  },
                  7,
                ],
              },
              "Active",
              "Inactive",
            ],
          },
        },
      },
      { $sort: { lastActivity: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    const activitySummary = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: { $in: ["accepted", "decline", "missed"] },
        },
      },
      {
        $group: {
          _id: "$professional_id",
          lastActivity: { $max: "$call_recieved_at" },
        },
      },
      {
        $group: {
          _id: null,
          totalProfessionals: { $sum: 1 },
          activeProfessionals: {
            $sum: {
              $cond: [
                {
                  $lt: [
                    {
                      $divide: [
                        { $subtract: [new Date(), "$lastActivity"] },
                        86400000,
                      ],
                    },
                    7,
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    res.json({
      success: true,
      data: activityStatus,
      summary: activitySummary[0] || {
        totalProfessionals: 0,
        activeProfessionals: 0,
      },
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/short-calls
 * Professionals with short call durations
 */
router.get("/professionals/short-calls", async (req, res) => {
  try {
    const {
      timeframe = "30d",
      page = 1,
      limit = 50,
      maxDuration = 60,
    } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const shortCalls = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          call_duration: { $lte: parseInt(maxDuration) },
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          shortCallsCount: { $sum: 1 },
          avgShortCallDuration: { $avg: "$call_duration" },
          totalCalls: { $sum: 1 },
          shortestCall: { $min: "$call_duration" },
          longestShortCall: { $max: "$call_duration" },
        },
      },
      {
        $addFields: {
          shortCallRate: {
            $divide: ["$shortCallsCount", "$totalCalls"],
          },
        },
      },
      { $sort: { shortCallsCount: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    // Get duration buckets (10s, 20s, 30s, 1min)
    const durationBuckets = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          call_duration: { $lte: parseInt(maxDuration) },
        },
      },
      {
        $bucket: {
          groupBy: "$call_duration",
          boundaries: [0, 10, 20, 30, 60],
          default: "60+",
          output: {
            count: { $sum: 1 },
            professionals: { $addToSet: "$professional_id" },
          },
        },
      },
    ]);

    res.json({
      success: true,
      data: shortCalls,
      durationBuckets: durationBuckets,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
      maxDuration: parseInt(maxDuration),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/low-performers
 * Professionals with least calls
 */
router.get("/professionals/low-performers", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50, minCalls = 5 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const lowPerformers = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          totalCalls: { $sum: 1 },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          avgCallDuration: { $avg: "$call_duration" },
          lastCallAt: { $max: "$call_recieved_at" },
        },
      },
      {
        $match: {
          totalCalls: { $lt: parseInt(minCalls) },
        },
      },
      { $sort: { totalCalls: 1, lastCallAt: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: lowPerformers,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
      minCallsThreshold: parseInt(minCalls),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/peak-hours
 * Peak hours analysis for professionals
 */
router.get("/professionals/peak-hours", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const peakHours = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
        },
      },
      {
        $addFields: {
          hour: { $hour: { $add: ["$call_recieved_at", 19800000] } }, // Convert to IST
        },
      },
      {
        $group: {
          _id: {
            professional_id: "$professional_id",
            hour: "$hour",
          },
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          callsInHour: { $sum: 1 },
          earningsInHour: { $sum: "$amount_added_to_professionl" },
        },
      },
      {
        $group: {
          _id: "$_id.professional_id",
          professionalName: { $first: "$professionalName" },
          phoneNumber: { $first: "$phoneNumber" },
          hourlyStats: {
            $push: {
              hour: "$_id.hour",
              calls: "$callsInHour",
              earnings: "$earningsInHour",
            },
          },
          totalCalls: { $sum: "$callsInHour" },
          peakHour: {
            $max: {
              calls: "$callsInHour",
              hour: "$_id.hour",
            },
          },
        },
      },
      {
        $addFields: {
          peakHourData: {
            $arrayElemAt: [
              {
                $filter: {
                  input: "$hourlyStats",
                  cond: {
                    $eq: ["$$this.calls", { $max: "$hourlyStats.calls" }],
                  },
                },
              },
              0,
            ],
          },
        },
      },
      { $sort: { "peakHourData.calls": -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: peakHours,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/churn-analysis
 * Churn analysis and retention metrics
 */
router.get("/professionals/churn-analysis", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const churnAnalysis = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          firstCallAt: { $min: "$call_recieved_at" },
          lastCallAt: { $max: "$call_recieved_at" },
          totalCalls: { $sum: 1 },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          callsLast7Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", sevenDaysAgo] }, 1, 0],
            },
          },
          callsLast30Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", thirtyDaysAgo] }, 1, 0],
            },
          },
        },
      },
      {
        $addFields: {
          daysSinceLastCall: {
            $divide: [{ $subtract: [now, "$lastCallAt"] }, 86400000],
          },
          tenureInDays: {
            $divide: [{ $subtract: ["$lastCallAt", "$firstCallAt"] }, 86400000],
          },
          churnRisk: {
            $cond: [
              {
                $gt: [
                  { $divide: [{ $subtract: [now, "$lastCallAt"] }, 86400000] },
                  14,
                ],
              },
              "High",
              {
                $cond: [
                  {
                    $gt: [
                      {
                        $divide: [
                          { $subtract: [now, "$lastCallAt"] },
                          86400000,
                        ],
                      },
                      7,
                    ],
                  },
                  "Medium",
                  "Low",
                ],
              },
            ],
          },
          retentionStatus: {
            $cond: [
              { $gt: ["$callsLast7Days", 0] },
              "Active",
              {
                $cond: [{ $gt: ["$callsLast30Days", 0] }, "At Risk", "Churned"],
              },
            ],
          },
        },
      },
      { $sort: { daysSinceLastCall: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    // Summary statistics
    const churnSummary = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          lastCallAt: { $max: "$call_recieved_at" },
          callsLast7Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", sevenDaysAgo] }, 1, 0],
            },
          },
          callsLast30Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", thirtyDaysAgo] }, 1, 0],
            },
          },
        },
      },
      {
        $group: {
          _id: null,
          totalProfessionals: { $sum: 1 },
          activeProfessionals: {
            $sum: { $cond: [{ $gt: ["$callsLast7Days", 0] }, 1, 0] },
          },
          atRiskProfessionals: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$callsLast7Days", 0] },
                    { $gt: ["$callsLast30Days", 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          churnedProfessionals: {
            $sum: { $cond: [{ $eq: ["$callsLast30Days", 0] }, 1, 0] },
          },
        },
      },
    ]);

    res.json({
      success: true,
      data: churnAnalysis,
      summary: churnSummary[0] || {},
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/retention-metrics
 * Detailed retention metrics
 */
router.get("/professionals/retention-metrics", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const retentionMetrics = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          firstCallAt: { $min: "$call_recieved_at" },
          lastCallAt: { $max: "$call_recieved_at" },
          totalCalls: { $sum: 1 },
          monthlyCallHistory: {
            $push: {
              date: "$call_recieved_at",
              month: {
                $dateToString: { format: "%Y-%m", date: "$call_recieved_at" },
              },
            },
          },
        },
      },
      {
        $addFields: {
          tenureMonths: {
            $ceil: {
              $divide: [
                { $subtract: ["$lastCallAt", "$firstCallAt"] },
                2629746000, // milliseconds in a month
              ],
            },
          },
          daysSinceJoining: {
            $divide: [{ $subtract: [new Date(), "$firstCallAt"] }, 86400000],
          },
          daysSinceLastCall: {
            $divide: [{ $subtract: [new Date(), "$lastCallAt"] }, 86400000],
          },
        },
      },
      {
        $addFields: {
          retentionScore: {
            $cond: [
              { $gt: ["$tenureMonths", 0] },
              { $divide: ["$totalCalls", "$tenureMonths"] },
              "$totalCalls",
            ],
          },
          lifeStage: {
            $cond: [
              { $lt: ["$daysSinceJoining", 30] },
              "New Professional",
              {
                $cond: [
                  { $lt: ["$daysSinceJoining", 90] },
                  "Growing",
                  {
                    $cond: [
                      { $lt: ["$daysSinceLastCall", 30] },
                      "Established",
                      "At Risk",
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      { $sort: { retentionScore: -1 } },
    ]);

    // Cohort analysis
    const cohortAnalysis = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          joinMonth: {
            $dateToString: {
              format: "%Y-%m",
              date: { $min: "$call_recieved_at" },
            },
          },
          lastCallAt: { $max: "$call_recieved_at" },
        },
      },
      {
        $group: {
          _id: "$joinMonth",
          totalJoined: { $sum: 1 },
          stillActive: {
            $sum: {
              $cond: [
                {
                  $gt: [
                    "$lastCallAt",
                    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $addFields: {
          retentionRate: {
            $cond: [
              { $gt: ["$totalJoined", 0] },
              { $divide: ["$stillActive", "$totalJoined"] },
              0,
            ],
          },
        },
      },
      { $sort: { _id: -1 } },
    ]);

    res.json({
      success: true,
      data: retentionMetrics,
      cohortAnalysis: cohortAnalysis,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/performance-summary
 * Overall performance summary for dashboard
 */
router.get("/professionals/performance-summary", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const summary = await CallHistory.aggregate([
      {
        $facet: {
          // Overall metrics
          overview: [
            {
              $match: {
                call_recieved_at: dateFilter,
                call_status: {
                  $in: [
                    "accepted",
                    "decline",
                    "missed",
                    "ringing",
                    "decline_by_user",
                  ],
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
                declinedCalls: {
                  $sum: { $cond: [{ $eq: ["$call_status", "decline"] }, 1, 0] },
                },
                missedCalls: {
                  $sum: { $cond: [{ $eq: ["$call_status", "missed"] }, 1, 0] },
                },
                ringingCalls: {
                  $sum: { $cond: [{ $eq: ["$call_status", "ringing"] }, 1, 0] },
                },
                userDeclinedCalls: {
                  $sum: {
                    $cond: [{ $eq: ["$call_status", "decline_by_user"] }, 1, 0],
                  },
                },
                uniqueProfessionals: { $addToSet: "$professional_id" },
                totalEarnings: { $sum: "$amount_added_to_professionl" },
              },
            },
          ],

          // Activity status
          activityStatus: [
            {
              $match: {
                call_status: "accepted",
                billing_status: "completed",
                // call_recieved_at: dateFilter,
              },
            },
            {
              $group: {
                _id: "$professional_id",
                lastActivity: { $max: "$call_recieved_at" },
              },
            },
            {
              $group: {
                _id: null,
                activeProfessionals: {
                  $sum: {
                    $cond: [
                      {
                        $gte: [
                          "$lastActivity",
                          new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                inactiveProfessionals: {
                  $sum: {
                    $cond: [
                      {
                        $lt: [
                          "$lastActivity",
                          new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],

          // Short calls analysis
          shortCalls: [
            {
              $match: {
                call_recieved_at: dateFilter,
                call_status: "accepted",
                billing_status: "completed",
                call_duration: { $lte: 60000 },
              },
            },
            {
              $group: {
                _id: null,
                under10s: {
                  $sum: { $cond: [{ $lte: ["$call_duration", 10000] }, 1, 0] },
                },
                under20s: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $gt: ["$call_duration", 10000] },
                          { $lte: ["$call_duration", 20000] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                under30s: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $gt: ["$call_duration", 20000] },
                          { $lte: ["$call_duration", 30000] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                under60s: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $gt: ["$call_duration", 30000] },
                          { $lte: ["$call_duration", 60000] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                // over1m: {
                //   $sum: {
                //     $cond: [
                //       {
                //         $gt: ["$call_duration", 60000],
                //       },
                //       1,
                //       0,
                //     ],
                //   },
                // },
              },
            },
          ],
        },
      },
    ]);

    const overviewData = summary[0].overview[0] || {};
    const activityData = summary[0].activityStatus[0] || {};
    const shortCallsData = summary[0].shortCalls[0] || {};

    res.json({
      success: true,
      data: {
        ...overviewData,
        uniqueProfessionalsCount: overviewData.uniqueProfessionals?.length || 0,
        acceptanceRate:
          overviewData.totalCalls > 0
            ? (
                (overviewData.acceptedCalls / overviewData.totalCalls) *
                100
              ).toFixed(2)
            : 0,
        ...activityData,
        shortCallsBreakdown: shortCallsData,
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/early-leavers
 * Professionals who tend to leave calls early or have pattern of short engagements
 */
router.get("/professionals/early-leavers", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;

    const earlyLeavers = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          call_duration: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },
          totalCalls: { $sum: 1 },
          avgDuration: { $avg: "$call_duration" },
          shortCalls: {
            $sum: { $cond: [{ $lte: ["$call_duration", 30] }, 1, 0] },
          },
          veryShortCalls: {
            $sum: { $cond: [{ $lte: ["$call_duration", 10] }, 1, 0] },
          },
          callDurations: { $push: "$call_duration" },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
        },
      },
      {
        $addFields: {
          shortCallRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              { $divide: ["$shortCalls", "$totalCalls"] },
              0,
            ],
          },
          veryShortCallRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              { $divide: ["$veryShortCalls", "$totalCalls"] },
              0,
            ],
          },
          earlyLeaverScore: {
            $add: [
              {
                $multiply: [
                  {
                    $cond: [
                      { $gt: ["$totalCalls", 0] },
                      { $divide: ["$shortCalls", "$totalCalls"] },
                      0,
                    ],
                  },
                  0.6,
                ],
              },
              {
                $multiply: [
                  {
                    $cond: [
                      { $gt: ["$totalCalls", 0] },
                      { $divide: ["$veryShortCalls", "$totalCalls"] },
                      0,
                    ],
                  },
                  0.4,
                ],
              },
            ],
          },
        },
      },
      {
        $match: {
          $or: [
            { shortCallRate: { $gte: 0.3 } }, // 30% or more short calls
            { veryShortCallRate: { $gte: 0.1 } }, // 10% or more very short calls
            { avgDuration: { $lte: 45 } }, // Average duration less than 45 seconds
          ],
        },
      },
      { $sort: { earlyLeaverScore: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: earlyLeavers,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/comparative-performance
 * Compare professionals across multiple metrics
 */
router.get("/professionals/comparative-performance", async (req, res) => {
  try {
    const {
      timeframe = "30d",
      sortBy = "totalEarnings",
      order = "desc",
    } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const sortOrder = order === "desc" ? -1 : 1;
    const sortField = {};
    sortField[sortBy] = sortOrder;

    const comparativeData = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          phoneNumber: { $first: "$professional_phone" },

          // Call metrics
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          declinedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "decline"] }, 1, 0] },
          },
          missedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "missed"] }, 1, 0] },
          },
          userDeclinedCalls: {
            $sum: {
              $cond: [{ $eq: ["$call_status", "decline_by_user"] }, 1, 0],
            },
          },

          // Financial metrics
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          totalDuration: { $sum: "$call_duration" },
          avgCallDuration: { $avg: "$call_duration" },

          // Performance metrics
          lastCallAt: { $max: "$call_recieved_at" },
          firstCallAt: { $min: "$call_recieved_at" },

          // Response patterns
          peakHour: {
            $first: {
              $arrayElemAt: [
                {
                  $split: [
                    {
                      $dateToString: {
                        format: "%H",
                        date: "$call_recieved_at",
                      },
                    },
                    "",
                  ],
                },
                0,
              ],
            },
          },
        },
      },
      {
        $addFields: {
          // Calculated metrics
          acceptanceRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$acceptedCalls", "$totalCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          declineRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$declinedCalls", "$totalCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          missedRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              {
                $multiply: [{ $divide: ["$missedCalls", "$totalCalls"] }, 100],
              },
              0,
            ],
          },
          avgEarningPerMinute: {
            $cond: [
              { $gt: ["$totalDuration", 0] },
              { $divide: ["$totalEarnings", "$totalDuration"] },
              0,
            ],
          },
          daysSinceLastCall: {
            $divide: [{ $subtract: [new Date(), "$lastCallAt"] }, 86400000],
          },
          tenureInDays: {
            $divide: [{ $subtract: ["$lastCallAt", "$firstCallAt"] }, 86400000],
          },
        },
      },
      { $sort: sortField },
    ]);

    res.json({
      success: true,
      data: comparativeData,
      timeframe,
      sortBy,
      order,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
