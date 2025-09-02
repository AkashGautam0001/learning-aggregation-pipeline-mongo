// ==========================================
// PRODUCTION-READY CALL ANALYTICS APIs
// Optimized for high-volume data (100K+ records)
// ==========================================

const express = require("express");
const router = express.Router();
const { CallHistory } = require("../models/call_history_model");
const { getTodayISTCustomRange } = require("./stats_route");
const { getAppQuery } = require("../utils/helper");

/**
 * GET /api/v1/analytics/dashboard/overview
 * Main dashboard KPIs - Highly optimized aggregation
 * Frontend: Dashboard home page
 * API Testing : Done (27-08-2025)
 * Status : Live
 */
router.get("/dashboard/overview", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "1d" } = req.query; // 1d, 7d, 30d, 90d
    const dateFilter = getDateFilter(timeframe);
    const overview = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $facet: {
          totalCalls: [{ $count: "count" }],
          totalRevenue: [
            { $group: { _id: null, total: { $sum: "$call_charged" } } },
          ],
          totalDuration: [
            { $group: { _id: null, total: { $sum: "$call_duration" } } },
          ],
          avgCallDuration: [
            { $group: { _id: null, avg: { $avg: "$call_duration" } } },
          ],
          totalTax: [{ $group: { _id: null, total: { $sum: "$tax_amount" } } }],
          uniqueUsers: [{ $group: { _id: "$user_id" } }, { $count: "count" }],
          uniqueProfessionals: [
            { $group: { _id: "$professional_id" } },
            { $count: "count" },
          ],
        },
      },
    ]);

    return res.status(200).json({
      success: true,
      message: "Dashboard overview fetched successfully",
      data: formatOverviewData(overview[0]),
      timeframe,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/dashboard/realtime-stats
 * Real-time metrics for dashboard
 * Frontend: Dashboard live stats widget
 * API Testing : Done (27-08-2025)
 * Status : Stopped
 */
router.get("/dashboard/realtime-stats", async (req, res) => {
  try {
    const dateFilter = getDateFilter("1d");
    const appQuery = getAppQuery(req.headers["x-app-name"] ?? "feelzy");
    const realtimeStats = await CallHistory.aggregate([
      {
        $facet: {
          activeCalls: [
            { $match: { call_status: { $in: ["ongoing", "connected"] } } },
            { $count: "count" },
          ],
          todayCalls: [
            {
              $match: {
                call_recieved_at: dateFilter,
                call_status: "accepted",
                billing_status: "completed",
                ...appQuery,
              },
            },
            { $count: "count" },
          ],
          todayRevenue: [
            {
              $match: {
                call_recieved_at: dateFilter,
                call_status: "accepted",
                billing_status: "completed",
                ...appQuery,
              },
            },
            { $group: { _id: null, total: { $sum: "$call_charged" } } },
          ],
        },
      },
    ]);
    res.json({
      success: true,
      data: realtimeStats[0],
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/revenue/overview
 * Revenue breakdown and trends
 * Frontend: Revenue analytics page
 * API Testing : Done (27-08-2025)
 * Status : Stopped
 */
router.get("/revenue/overview", async (req, res) => {
  try {
    const { timeframe = "30d", granularity = "daily" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const groupBy = getGroupByFormat(granularity);
    const appQuery = getAppQuery(req.headers["x-app-name"] ?? "feelzy");
    const revenueData = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: groupBy,
          totalRevenue: { $sum: "$call_charged" },
          platformRevenue: {
            $sum: {
              $subtract: ["$call_charged", "$amount_added_to_professionl"],
            },
          },
          professionalRevenue: { $sum: "$amount_added_to_professionl" },
          taxCollected: { $sum: "$tax_amount" },
          callCount: { $sum: 1 },
          avgRevenuePerCall: { $avg: "$call_charged" },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      data: revenueData,
      timeframe,
      granularity,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/revenue/top-earners
 * Top earning professionals
 * Frontend: Revenue analytics - top performers section
 * API Testing : Done (27-08-2025)
 * Status : Stopped
 */
router.get("/revenue/top-earners", async (req, res) => {
  try {
    const { timeframe = "30d", limit = 20, page = 1, search = "" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    // Convert to integers and validate
    const limitInt = parseInt(limit);
    const pageInt = parseInt(page);
    const skip = (pageInt - 1) * limitInt;

    // Build match conditions
    let matchConditions = {
      call_recieved_at: dateFilter,
      call_status: "accepted",
      billing_status: "completed",
    };

    // Add search conditions if search term is provided
    if (search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      matchConditions.$or = [
        { professional_name: searchRegex },
        { professional_phone: searchRegex },
      ];
    }

    // Get total count for pagination metadata
    const totalCountPipeline = [
      {
        $match: matchConditions,
      },
      {
        $group: {
          _id: "$professional_id",
          totalEarnings: { $sum: "$amount_added_to_professionl" },
        },
      },
      {
        $count: "total",
      },
    ];

    const totalCountResult = await CallHistory.aggregate(totalCountPipeline);
    const totalRecords =
      totalCountResult.length > 0 ? totalCountResult[0].total : 0;
    const totalPages = Math.ceil(totalRecords / limitInt);

    // Main aggregation pipeline with pagination
    const topEarners = await CallHistory.aggregate([
      {
        $match: matchConditions,
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          // professionalPhone: { $first: "$professional_phone" },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          avgCallDuration: { $avg: "$call_duration" },
          avgEarningPerCall: { $avg: "$amount_added_to_professionl" },
        },
      },
      { $sort: { totalEarnings: -1 } },
      { $skip: skip },
      { $limit: limitInt },
      {
        $lookup: {
          from: "professionals",
          localField: "_id",
          foreignField: "professional_id",
          as: "professionalDetails",
        },
      },
    ]);

    res.json({
      success: true,
      data: topEarners,
      pagination: {
        currentPage: pageInt,
        totalPages: totalPages,
        totalRecords: totalRecords,
        limit: limitInt,
        hasNextPage: pageInt < totalPages,
        hasPreviousPage: pageInt > 1,
      },
      timeframe,
      searchTerm: search,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/revenue/time-slots
 * Revenue by time slots
 * Frontend: Revenue analytics - time-based insights
 */
router.get("/revenue/time-slots", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const timeSlotRevenue = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: { $hour: "$call_recieved_at" },
          totalRevenue: { $sum: "$call_charged" },
          callCount: { $sum: 1 },
          avgRevenuePerCall: { $avg: "$call_charged" },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      data: timeSlotRevenue,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 🚀 ENHANCED USER ANALYTICS APIs
// ==========================================

/**
 * Database Indexes for Optimization (10M+ entries)
 * Add these indexes for optimal performance:
 */

/*
// Essential indexes for user analytics
db.call_histories.createIndex({ "user_id": 1, "call_status": 1 })
db.call_histories.createIndex({ "call_recieved_at": 1, "call_status": 1 })
db.call_histories.createIndex({ "user_id": 1, "call_recieved_at": 1, "call_status": 1 })
db.call_histories.createIndex({ "call_status": 1, "amount_deducted_from_user": 1 })
db.call_histories.createIndex({ "call_type": 1, "call_status": 1, "call_recieved_at": 1 })

// Compound index for engagement queries
db.call_histories.createIndex({ 
  "call_recieved_at": 1, 
  "call_status": 1, 
  "user_id": 1, 
  "amount_deducted_from_user": 1 
})
*/

/**
 * GET /api/v1/analytics/users/daily-active
 * Daily Active Users (DAU) with trend
 * Shows how many users are active each day
 */
router.get("/users/daily-active", async (req, res) => {
  try {
    const { days = "30d" } = req.query;
    const dateFilter = getDateFilter(days);
    const startDate = dateFilter.$gte;
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const dailyActiveUsers = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: { $gte: startDate },
          call_status: { $in: ["accepted", "ringing"] },
          ...appQuery,
        },
      },
      {
        $group: {
          _id: {
            date: {
              $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
            },
          },
          uniqueUsers: { $addToSet: "$user_id" },
          totalCalls: { $sum: 1 },
          totalRevenue: { $sum: "$amount_deducted_from_user" },
        },
      },
      {
        $project: {
          date: "$_id.date",
          activeUsers: { $size: "$uniqueUsers" },
          totalCalls: 1,
          totalRevenue: 1,
          _id: 0,
        },
      },
      { $sort: { date: 1 } },
    ]);

    // Fill missing dates with 0 users
    const filledData = [];
    const currentDate = new Date(startDate);
    const endDate = new Date();

    while (currentDate <= endDate) {
      const dateStr = currentDate.toISOString().split("T")[0];
      const existing = dailyActiveUsers.find((d) => d.date === dateStr);

      filledData.push({
        date: dateStr,
        activeUsers: existing?.activeUsers || 0,
        totalCalls: existing?.totalCalls || 0,
        totalRevenue: existing?.totalRevenue || 0,
      });

      currentDate.setDate(currentDate.getDate() + 1);
    }

    res.json({
      success: true,
      data: filledData,
      summary: {
        avgDAU:
          filledData.reduce((sum, day) => sum + day.activeUsers, 0) /
          filledData.length,
        peakDAU: Math.max(...filledData.map((d) => d.activeUsers)),
        totalDays: filledData.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * REFACTORED: Original engagement API with optimization
 */
router.get("/users/engagement", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 20 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    // Optimized with proper indexing
    const userEngagement = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          avgCallDuration: { $avg: "$call_duration" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
          audioCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "voice"] }, 1, 0] },
          },
          videoCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "video"] }, 1, 0] },
          },
        },
      },
      {
        $addFields: {
          uniqueProfessionalCount: { $size: "$uniqueProfessionals" },
          daysSinceFirstCall: {
            $divide: [
              { $subtract: [new Date(), "$firstCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
          daysSinceLastCall: {
            $divide: [
              { $subtract: [new Date(), "$lastCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
        },
      },
      { $sort: { totalSpent: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    // Get total count for pagination
    const totalCount = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
        },
      },
      { $group: { _id: "$user_id" } },
      { $count: "total" },
    ]);

    res.json({
      success: true,
      data: userEngagement,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalCount[0]?.total || 0,
        pages: Math.ceil((totalCount[0]?.total || 0) / parseInt(limit)),
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/call-types
 * Audio vs Video call distribution
 * Shows user preferences for call types
 */
router.get("/users/call-types", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const callTypeAnalysis = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: {
            callType: "$call_type",
            userId: "$user_id",
          },
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
        },
      },
      {
        $group: {
          _id: "$_id.callType",
          uniqueUsers: { $sum: 1 },
          totalCalls: { $sum: "$totalCalls" },
          totalDuration: { $sum: "$totalDuration" },
          totalRevenue: { $sum: "$totalSpent" },
          avgCallsPerUser: { $avg: "$totalCalls" },
        },
      },
      { $sort: { totalCalls: -1 } },
    ]);

    // Also get per-user breakdown
    const userPreferences = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          audioCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "voice"] }, 1, 0] },
          },
          videoCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "video"] }, 1, 0] },
          },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
        },
      },
      {
        $addFields: {
          preferredType: {
            $cond: [
              { $gt: ["$audioCalls", "$videoCalls"] },
              "voice",
              {
                $cond: [
                  { $gt: ["$videoCalls", "$audioCalls"] },
                  "video",
                  "mixed",
                ],
              },
            ],
          },
          audioPercentage: {
            $multiply: [{ $divide: ["$audioCalls", "$totalCalls"] }, 100],
          },
        },
      },
      { $sort: { totalSpent: -1 } },
      { $limit: 100 }, // Limit for performance
    ]);

    res.json({
      success: true,
      data: {
        callTypeDistribution: callTypeAnalysis,
        userPreferences: userPreferences,
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/cohort-retention
 * Cohort-based retention analysis
 * Groups users by signup week/month and tracks retention
 */
router.get("/users/cohort-retention", async (req, res) => {
  try {
    const { period = "weekly" } = req.query; // weekly or monthly
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const formatString = period === "weekly" ? "%Y-W%U" : "%Y-%m";

    const cohortAnalysis = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          firstCallDate: { $min: "$call_recieved_at" },
          allCallDates: { $addToSet: "$call_recieved_at" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
        },
      },
      {
        $addFields: {
          cohort: {
            $dateToString: {
              format: formatString,
              date: "$firstCallDate",
            },
          },
        },
      },
      {
        $unwind: "$allCallDates",
      },
      {
        $addFields: {
          callPeriod: {
            $dateToString: {
              format: formatString,
              date: "$allCallDates",
            },
          },
          periodsSinceFirst: {
            $divide: [
              { $subtract: ["$allCallDates", "$firstCallDate"] },
              period === "weekly"
                ? 7 * 24 * 60 * 60 * 1000
                : 30 * 24 * 60 * 60 * 1000,
            ],
          },
        },
      },
      {
        $group: {
          _id: {
            cohort: "$cohort",
            period: { $floor: "$periodsSinceFirst" },
          },
          activeUsers: { $addToSet: "$_id" },
          revenue: { $sum: "$totalSpent" },
        },
      },
      {
        $group: {
          _id: "$_id.cohort",
          periods: {
            $push: {
              period: "$_id.period",
              users: { $size: "$activeUsers" },
              revenue: "$revenue",
            },
          },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 12 }, // Last 12 cohorts
    ]);

    res.json({
      success: true,
      data: cohortAnalysis,
      period,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/retention
 * User retention analysis
 * Frontend: User analytics - retention section
 */
router.get("/users/retention", async (req, res) => {
  try {
    const { timeframe = "90d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const retentionData = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          callDates: {
            $addToSet: {
              $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
            },
          },
          totalCalls: { $sum: 1 },
        },
      },
      {
        $addFields: {
          activeDays: { $size: "$callDates" },
          isRetained: { $gt: ["$totalCalls", 1] },
        },
      },
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          retainedUsers: { $sum: { $cond: ["$isRetained", 1, 0] } },
          avgActiveDays: { $avg: "$activeDays" },
        },
      },
    ]);

    res.json({
      success: true,
      data: retentionData[0] || {},
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/churn-risk
 * Identify users at risk of churning
 * Users who haven't called in X days but were previously active
 */
router.get("/users/churn-risk", async (req, res) => {
  try {
    const { inactiveDays = 7, minPreviousCalls = 2 } = req.query;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(inactiveDays));
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const churnRiskUsers = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          lastCallDate: { $max: "$call_recieved_at" },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          avgCallDuration: { $avg: "$call_duration" },
          firstCallDate: { $min: "$call_recieved_at" },
        },
      },
      {
        $match: {
          lastCallDate: { $lt: cutoffDate },
          totalCalls: { $gte: parseInt(minPreviousCalls) },
        },
      },
      {
        $addFields: {
          daysSinceLastCall: {
            $divide: [
              { $subtract: [new Date(), "$lastCallDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
          churnRiskScore: {
            $multiply: [
              {
                $divide: [
                  { $subtract: [new Date(), "$lastCallDate"] },
                  1000 * 60 * 60 * 24,
                ],
              },
              { $divide: ["$totalSpent", 1000] }, // Weight by spending
            ],
          },
        },
      },
      { $sort: { churnRiskScore: -1 } },
      { $limit: 50 },
    ]);

    res.json({
      success: true,
      data: churnRiskUsers,
      summary: {
        totalAtRisk: churnRiskUsers.length,
        potentialLostRevenue: churnRiskUsers.reduce(
          (sum, u) => sum + u.totalSpent,
          0
        ),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/segments
 * User segmentation analysis
 * Segments users by behavior patterns
 */
router.get("/users/segments", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const userSegments = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalDuration: { $sum: "$call_duration" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
        },
      },
      {
        $addFields: {
          avgSpendPerCall: { $divide: ["$totalSpent", "$totalCalls"] },
          daysSinceFirst: {
            $divide: [
              { $subtract: [new Date(), "$firstCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
          uniqueProfessionalCount: { $size: "$uniqueProfessionals" },
          segment: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 5000] },
                      { $gte: ["$totalCalls", 10] },
                    ],
                  },
                  then: "VIP",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 1000] },
                      { $gte: ["$totalCalls", 5] },
                    ],
                  },
                  then: "High Value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalCalls", 3] },
                      { $gte: ["$totalSpent", 200] },
                    ],
                  },
                  then: "Regular",
                },
                {
                  case: { $eq: ["$totalCalls", 1] },
                  then: "One-time",
                },
              ],
              default: "Low Engagement",
            },
          },
        },
      },
      {
        $group: {
          _id: "$segment",
          userCount: { $sum: 1 },
          totalRevenue: { $sum: "$totalSpent" },
          avgSpent: { $avg: "$totalSpent" },
          avgCalls: { $avg: "$totalCalls" },
          avgLifetimeDays: { $avg: "$daysSinceFirst" },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    res.json({
      success: true,
      data: userSegments,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/activity-heatmap
 * User activity patterns by hour/day
 * Shows when users are most active
 */
router.get("/users/activity-heatmap", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const activityHeatmap = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $addFields: {
          hour: { $hour: "$call_recieved_at" },
          dayOfWeek: { $dayOfWeek: "$call_recieved_at" }, // 1=Sunday, 7=Saturday
        },
      },
      {
        $group: {
          _id: {
            hour: "$hour",
            dayOfWeek: "$dayOfWeek",
          },
          callCount: { $sum: 1 },
          uniqueUsers: { $addToSet: "$user_id" },
          totalRevenue: { $sum: "$amount_deducted_from_user" },
        },
      },
      {
        $project: {
          hour: "$_id.hour",
          dayOfWeek: "$_id.dayOfWeek",
          callCount: 1,
          uniqueUsers: { $size: "$uniqueUsers" },
          totalRevenue: 1,
          _id: 0,
        },
      },
      { $sort: { dayOfWeek: 1, hour: 1 } },
    ]);

    res.json({
      success: true,
      data: activityHeatmap,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/top-spenders
 * Top spending users with pagination
 * Enhanced user engagement list with all users
 */
router.get("/users/top-spenders", async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      timeframe = "30d",
      sortBy = "totalSpent",
      sortOrder = "desc",
    } = req.query;

    const dateFilter = getDateFilter(timeframe);
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortDirection = sortOrder === "desc" ? -1 : 1;
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    // Create index for optimization
    // db.call_histories.createIndex({ "call_recieved_at": 1, "call_status": 1, "user_id": 1 })

    const pipeline = [
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          avgCallDuration: { $avg: "$call_duration" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
          audioCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "audio"] }, 1, 0] },
          },
          videoCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "video"] }, 1, 0] },
          },
        },
      },
      {
        $addFields: {
          uniqueProfessionalCount: { $size: "$uniqueProfessionals" },
          daysSinceFirstCall: {
            $divide: [
              { $subtract: [new Date(), "$firstCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
          daysSinceLastCall: {
            $divide: [
              { $subtract: [new Date(), "$lastCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
          avgSpendPerCall: { $divide: ["$totalSpent", "$totalCalls"] },
          callFrequency: {
            $divide: [
              "$totalCalls",
              {
                $divide: [
                  { $subtract: ["$lastCall", "$firstCall"] },
                  1000 * 60 * 60 * 24,
                ],
              },
            ],
          },
        },
      },
    ];

    // Get total count for pagination
    const totalPipeline = [...pipeline, { $count: "total" }];
    const totalResult = await CallHistory.aggregate(totalPipeline);
    const total = totalResult[0]?.total || 0;

    // Get paginated results
    const dataPipeline = [
      ...pipeline,
      { $sort: { [sortBy]: sortDirection } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ];

    const users = await CallHistory.aggregate(dataPipeline);

    res.json({
      success: true,
      data: users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit)),
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/behavior-patterns
 * User behavior pattern analysis
 * Identifies usage patterns and preferences
 */
router.get("/users/behavior-patterns", async (req, res) => {
  try {
    const { timeframe = "90d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const behaviorPatterns = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $addFields: {
          hour: { $hour: "$call_recieved_at" },
          dayOfWeek: { $dayOfWeek: "$call_recieved_at" },
          isWeekend: { $in: [{ $dayOfWeek: "$call_recieved_at" }, [1, 7]] },
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          avgCallDuration: { $avg: "$call_duration" },

          // Time preferences
          morningCalls: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$hour", 6] }, { $lt: ["$hour", 12] }] },
                1,
                0,
              ],
            },
          },
          afternoonCalls: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$hour", 12] }, { $lt: ["$hour", 17] }] },
                1,
                0,
              ],
            },
          },
          eveningCalls: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$hour", 17] }, { $lt: ["$hour", 22] }] },
                1,
                0,
              ],
            },
          },
          nightCalls: {
            $sum: {
              $cond: [
                { $or: [{ $gte: ["$hour", 22] }, { $lt: ["$hour", 6] }] },
                1,
                0,
              ],
            },
          },

          weekendCalls: { $sum: { $cond: ["$isWeekend", 1, 0] } },
          weekdayCalls: { $sum: { $cond: [{ $not: "$isWeekend" }, 1, 0] } },

          // Call type preferences
          audioCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "voice"] }, 1, 0] },
          },
          videoCalls: {
            $sum: { $cond: [{ $eq: ["$call_type", "video"] }, 1, 0] },
          },

          uniqueProfessionals: { $addToSet: "$professional_id" },
        },
      },
      {
        $addFields: {
          preferredTimeSlot: {
            $switch: {
              branches: [
                {
                  case: {
                    $eq: [
                      {
                        $max: [
                          "$morningCalls",
                          "$afternoonCalls",
                          "$eveningCalls",
                          "$nightCalls",
                        ],
                      },
                      "$morningCalls",
                    ],
                  },
                  then: "Morning",
                },
                {
                  case: {
                    $eq: [
                      {
                        $max: [
                          "$morningCalls",
                          "$afternoonCalls",
                          "$eveningCalls",
                          "$nightCalls",
                        ],
                      },
                      "$afternoonCalls",
                    ],
                  },
                  then: "Afternoon",
                },
                {
                  case: {
                    $eq: [
                      {
                        $max: [
                          "$morningCalls",
                          "$afternoonCalls",
                          "$eveningCalls",
                          "$nightCalls",
                        ],
                      },
                      "$eveningCalls",
                    ],
                  },
                  then: "Evening",
                },
              ],
              default: "Night",
            },
          },
          preferredDayType: {
            $cond: [
              { $gt: ["$weekendCalls", "$weekdayCalls"] },
              "Weekend",
              "Weekday",
            ],
          },
          preferredCallType: {
            $cond: [{ $gt: ["$audioCalls", "$videoCalls"] }, "Audio", "Video"],
          },
          loyaltyLevel: { $size: "$uniqueProfessionals" },
        },
      },
      { $sort: { totalSpent: -1 } },
    ]);

    // Aggregate patterns for summary
    const patternSummary = {
      timeSlotPreferences: {},
      dayTypePreferences: { Weekend: 0, Weekday: 0 },
      callTypePreferences: { Audio: 0, Video: 0 },
    };

    behaviorPatterns.forEach((user) => {
      // Time slot preferences
      patternSummary.timeSlotPreferences[user.preferredTimeSlot] =
        (patternSummary.timeSlotPreferences[user.preferredTimeSlot] || 0) + 1;

      // Day type preferences
      patternSummary.dayTypePreferences[user.preferredDayType]++;

      // Call type preferences
      patternSummary.callTypePreferences[user.preferredCallType]++;
    });

    res.json({
      success: true,
      data: behaviorPatterns,
      patterns: patternSummary,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * OPTIMIZED: Enhanced LTV with better bucketing and insights
 */
router.get("/users/ltv-enhanced", async (req, res) => {
  try {
    // Add index: db.call_histories.createIndex({ "user_id": 1, "call_status": 1, "amount_deducted_from_user": 1 })
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const ltvAnalysis = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
        },
      },
      {
        $addFields: {
          lifetimeDays: {
            $max: [
              1, // Minimum 1 day to avoid division by zero
              {
                $divide: [
                  { $subtract: ["$lastCall", "$firstCall"] },
                  1000 * 60 * 60 * 24,
                ],
              },
            ],
          },
          avgSpendPerCall: { $divide: ["$totalSpent", "$totalCalls"] },
          callFrequency: {
            $divide: [
              "$totalCalls",
              {
                $max: [
                  1,
                  {
                    $divide: [
                      { $subtract: ["$lastCall", "$firstCall"] },
                      1000 * 60 * 60 * 24,
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $facet: {
          // LTV Distribution
          ltvBuckets: [
            {
              $bucket: {
                groupBy: "$totalSpent",
                boundaries: [
                  0, 100, 500, 1000, 2000, 5000, 10000, 25000, 50000,
                ],
                default: "50000+",
                output: {
                  userCount: { $sum: 1 },
                  avgLifetimeDays: { $avg: "$lifetimeDays" },
                  avgTotalCalls: { $avg: "$totalCalls" },
                  avgSpendPerCall: { $avg: "$avgSpendPerCall" },
                  totalRevenue: { $sum: "$totalSpent" },
                  avgCallFrequency: { $avg: "$callFrequency" },
                },
              },
            },
          ],
          // Overall metrics
          summary: [
            {
              $group: {
                _id: null,
                totalUsers: { $sum: 1 },
                totalRevenue: { $sum: "$totalSpent" },
                avgLTV: { $avg: "$totalSpent" },
                avgLifetimeDays: { $avg: "$lifetimeDays" },
                avgCallsPerUser: { $avg: "$totalCalls" },
              },
            },
          ],
        },
      },
    ]);

    res.json({
      success: true,
      data: {
        distribution: ltvAnalysis[0].ltvBuckets,
        summary: ltvAnalysis[0].summary[0],
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/users/growth-metrics
 * User acquisition and growth metrics
 * New users over time, growth rate, etc.
 */
router.get("/users/growth-metrics", async (req, res) => {
  try {
    const { period = "daily", days = 30 } = req.query;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const formatString =
      period === "daily"
        ? "%Y-%m-%d"
        : period === "weekly"
        ? "%Y-W%U"
        : "%Y-%m";

    const growthMetrics = await CallHistory.aggregate([
      {
        $match: {
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$user_id",
          firstCallDate: { $min: "$call_recieved_at" },
          totalSpent: { $sum: "$amount_deducted_from_user" },
        },
      },
      { $match: { firstCallDate: { $gte: startDate } } },
      {
        $group: {
          _id: {
            period: {
              $dateToString: {
                format: formatString,
                date: "$firstCallDate",
              },
            },
          },
          newUsers: { $sum: 1 },
          totalSpentByNewUsers: { $sum: "$totalSpent" },
        },
      },
      { $sort: { "_id.period": 1 } },
    ]);

    // Calculate growth rate
    const growthData = growthMetrics.map((item, index) => {
      const prevItem = growthMetrics[index - 1];
      const growthRate = prevItem
        ? (
            ((item.newUsers - prevItem.newUsers) / prevItem.newUsers) *
            100
          ).toFixed(1)
        : 0;

      return {
        period: item._id.period,
        newUsers: item.newUsers,
        totalSpentByNewUsers: item.totalSpentByNewUsers,
        growthRate: parseFloat(growthRate),
      };
    });

    res.json({
      success: true,
      data: growthData,
      summary: {
        totalNewUsers: growthMetrics.reduce(
          (sum, item) => sum + item.newUsers,
          0
        ),
        avgGrowthRate:
          growthData.length > 0
            ? growthData.reduce((sum, item) => sum + item.growthRate, 0) /
              growthData.length
            : 0,
        totalRevenueFromNewUsers: growthMetrics.reduce(
          (sum, item) => sum + item.totalSpentByNewUsers,
          0
        ),
      },
      period,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 👨‍💼 PROFESSIONAL ANALYTICS APIs (Page 4)
// ==========================================

/**
 * GET /api/v1/analytics/professionals/performance
 * Professional performance metrics
 * Frontend: Professional analytics page
 */
router.get("/professionals/performance", async (req, res) => {
  try {
    const { timeframe = "30d", page = 1, limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const skip = (page - 1) * limit;
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const professionalPerformance = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: dateFilter,
          call_status: "accepted",
          billing_status: "completed",
          ...appQuery,
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          avgCallDuration: { $avg: "$call_duration" },
          avgEarningPerMinute: {
            $avg: {
              $cond: [
                { $gt: ["$call_duration", 0] },
                { $divide: ["$amount_added_to_professionl", "$call_duration"] },
                0,
              ],
            },
          },
        },
      },
      { $sort: { totalEarnings: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: professionalPerformance,
      pagination: { page: parseInt(page), limit: parseInt(limit) },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/professionals/:professionalId/detailed
 * Detailed analytics for specific professional
 * Frontend: Individual professional detailed view
 */
router.get("/professionals/:professionalId/detailed", async (req, res) => {
  try {
    const { professionalId } = req.params;
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const detailedAnalytics = await CallHistory.aggregate([
      {
        $match: {
          professional_id: parseInt(professionalId),
          call_recieved_at: dateFilter,
          call_status: "accepted",
        },
      },
      {
        $facet: {
          overview: [
            {
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                totalDuration: { $sum: "$call_duration" },
                totalEarnings: { $sum: "$amount_added_to_professionl" },
                avgCallDuration: { $avg: "$call_duration" },
                uniqueUsers: { $addToSet: "$user_id" },
              },
            },
          ],
          dailyStats: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$call_recieved_at",
                  },
                },
                calls: { $sum: 1 },
                duration: { $sum: "$call_duration" },
                earnings: { $sum: "$amount_added_to_professionl" },
              },
            },
            { $sort: { _id: 1 } },
          ],
          hourlyDistribution: [
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                calls: { $sum: 1 },
                avgDuration: { $avg: "$call_duration" },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]);

    res.json({
      success: true,
      data: detailedAnalytics[0],
      professionalId,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 📞 CALL QUALITY ANALYTICS APIs (Page 5)
// ==========================================

// 1. OVERVIEW METRICS API - Core KPIs only

router.get("/quality/overview", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "1d", call_type = "all" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };
    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    // Single optimized aggregation for overview metrics
    const overviewMetrics = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          completedCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                1,
                0,
              ],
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
          totalDuration: {
            $sum: {
              $cond: [
                { $eq: ["$call_status", "accepted"] },
                "$call_duration",
                0,
              ],
            },
          },
          shortCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $lt: ["$call_duration", 30] },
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
        $project: {
          totalCalls: 1,
          acceptedCalls: 1,
          completedCalls: 1,
          totalDuration: 1,
          shortCalls: 1,
          revenue: "$totalRevenue",
          avgCallDuration: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              { $divide: ["$totalDuration", "$acceptedCalls"] },
              0,
            ],
          },
          successRate: {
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
          completionRate: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$completedCalls", "$acceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          dropOffRate: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$shortCalls", "$acceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          revenuePerCall: {
            $cond: [
              { $gt: ["$completedCalls", 0] },
              { $divide: ["$totalRevenue", "$completedCalls"] },
              0,
            ],
          },
        },
      },
    ]);

    return res.status(200).json({
      success: true,
      data: overviewMetrics[0] || {},
      filters: { timeframe, call_type },
      cached: false,
    });
  } catch (error) {
    console.error("Overview metrics error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. CALL STATUS BREAKDOWN API
router.get("/quality/status-breakdown", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "1d", call_type = "all" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };

    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const statusBreakdown = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: "$call_status",
          count: { $sum: 1 },
          avgDuration: {
            $avg: {
              $cond: [{ $gt: ["$call_duration", 0] }, "$call_duration", null],
            },
          },
          revenue: {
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
          status: "$_id",
          count: 1,
          avgDuration: { $ifNull: ["$avgDuration", 0] },
          revenue: 1,
          _id: 0,
        },
      },
      { $sort: { count: -1 } },
    ]);

    res.json({
      success: true,
      data: statusBreakdown,
      filters: { timeframe, call_type },
    });
  } catch (error) {
    console.error("Status breakdown error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. BILLING STATUS BREAKDOWN API
router.get("/quality/billing-breakdown", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "1d", call_type = "all" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };

    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const billingBreakdown = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: "$billing_status",
          count: { $sum: 1 },
          revenue: {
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
          status: "$_id",
          count: 1,
          revenue: 1,
          _id: 0,
        },
      },
      { $sort: { count: -1 } },
    ]);

    console.log("Billing breakdown:", billingBreakdown);

    res.status(200).json({
      success: true,
      data: billingBreakdown,
      filters: { timeframe, call_type },
    });
  } catch (error) {
    console.error("Billing breakdown error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. CALL TYPE COMPARISON API
router.get("/quality/call-type-comparison", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "1d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const callTypeComparison = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, ...appQuery } },
      {
        $group: {
          _id: "$call_type",
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          completedCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          revenue: {
            $sum: {
              $cond: [
                { $eq: ["$billing_status", "completed"] },
                "$call_charged",
                0,
              ],
            },
          },
          avgDuration: {
            $avg: {
              $cond: [
                { $eq: ["$call_status", "accepted"] },
                "$call_duration",
                null,
              ],
            },
          },
        },
      },
      {
        $project: {
          type: "$_id",
          totalCalls: 1,
          acceptedCalls: 1,
          completedCalls: 1,
          revenue: 1,
          avgDuration: { $ifNull: ["$avgDuration", 0] },
          successRate: {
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
          completionRate: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$completedCalls", "$acceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          revenuePerCall: {
            $cond: [
              { $gt: ["$completedCalls", 0] },
              { $divide: ["$revenue", "$completedCalls"] },
              0,
            ],
          },
          _id: 0,
        },
      },
      { $sort: { totalCalls: -1 } },
    ]);

    res.json({
      success: true,
      data: callTypeComparison,
      filters: { timeframe },
    });
  } catch (error) {
    console.error("Call type comparison error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. QUALITY MATRIX API (Call Status × Billing Status)
router.get("/quality/quality-matrix", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const { timeframe = "30d", call_type = "all" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appQuery = getAppQuery(appName);
    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };
    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const qualityMatrix = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: {
            callStatus: "$call_status",
            billingStatus: "$billing_status",
          },
          count: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [
                { $eq: ["$billing_status", "completed"] },
                "$call_charged",
                0,
              ],
            },
          },
          avgDuration: {
            $avg: {
              $cond: [{ $gt: ["$call_duration", 0] }, "$call_duration", null],
            },
          },
        },
      },
      {
        $project: {
          callStatus: "$_id.callStatus",
          billingStatus: "$_id.billingStatus",
          count: 1,
          revenue: 1,
          avgDuration: { $ifNull: ["$avgDuration", 0] },
          _id: 0,
        },
      },
      { $sort: { count: -1 } },
    ]);

    // Calculate quality scores
    const matrixWithQuality = qualityMatrix.map((item) => ({
      ...item,
      qualityScore: calculateQualityScore(
        item.callStatus,
        item.billingStatus,
        item.avgDuration
      ),
    }));

    res.json({
      success: true,
      data: matrixWithQuality,
      filters: { timeframe, call_type },
    });
  } catch (error) {
    console.error("Quality matrix error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. DAILY TRENDS API (Optimized with date bucketing)
router.get("/quality/daily-trends", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const { timeframe = "30d", call_type = "all", limit = 50 } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };
    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const dailyTrends = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: {
            date: {
              $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
            },
          },
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          completedCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          revenue: {
            $sum: {
              $cond: [
                { $eq: ["$billing_status", "completed"] },
                "$call_charged",
                0,
              ],
            },
          },
          shortCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $lt: ["$call_duration", 30] },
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
        $project: {
          date: "$_id.date",
          totalCalls: 1,
          acceptedCalls: 1,
          completedCalls: 1,
          revenue: 1,
          successRate: {
            $cond: [
              { $gt: ["$totalCalls", 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ["$acceptedCalls", "$totalCalls"] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
          completionRate: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              {
                $round: [
                  {
                    $multiply: [
                      { $divide: ["$completedCalls", "$acceptedCalls"] },
                      100,
                    ],
                  },
                  2,
                ],
              },
              0,
            ],
          },
          dropOffRate: {
            $cond: [
              { $gt: ["$acceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$shortCalls", "$acceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          _id: 0,
        },
      },
      { $sort: { date: -1 } },
      { $limit: parseInt(limit) },
    ]);

    res.json({
      success: true,
      data: dailyTrends.reverse(), // Reverse to get chronological order
      filters: { timeframe, call_type, limit },
    });
  } catch (error) {
    console.error("Daily trends error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7. HOURLY DISTRIBUTION API
router.get("/quality/hourly-distribution", async (req, res) => {
  try {
    const { timeframe = "30d", call_type = "all" } = req.query;
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = { call_recieved_at: dateFilter, ...appQuery };
    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const hourlyData = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: { $hour: "$call_recieved_at" },
          totalCalls: { $sum: 1 },
          acceptedCalls: {
            $sum: { $cond: [{ $eq: ["$call_status", "accepted"] }, 1, 0] },
          },
          completedCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          revenue: {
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
          hour: "$_id",
          hourLabel: {
            $concat: [
              { $cond: [{ $lt: ["$_id", 10] }, "0", ""] },
              { $toString: "$_id" },
              ":00",
            ],
          },
          totalCalls: 1,
          acceptedCalls: 1,
          completedCalls: 1,
          revenue: 1,
          successRate: {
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
          _id: 0,
        },
      },
      { $sort: { hour: 1 } },
    ]);

    res.json({
      success: true,
      data: hourlyData,
      filters: { timeframe, call_type },
    });
  } catch (error) {
    console.error("Hourly distribution error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 8. DROP-OFF ANALYSIS API
router.get("/quality/dropoff-analysis", async (req, res) => {
  try {
    const { timeframe = "30d", call_type = "all" } = req.query;
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);
    const dateFilter = getDateFilter(timeframe);

    const baseMatch = {
      call_recieved_at: dateFilter,
      call_status: "accepted", // Only analyze connected calls
      ...appQuery,
    };
    if (call_type !== "all") {
      baseMatch.call_type = call_type;
    }

    const dropOffAnalysis = await CallHistory.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalAcceptedCalls: { $sum: 1 },
          veryShortCalls: {
            $sum: { $cond: [{ $lt: ["$call_duration", 10] }, 1, 0] },
          },
          shortCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gte: ["$call_duration", 10] },
                    { $lt: ["$call_duration", 30] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          mediumCalls: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gte: ["$call_duration", 30] },
                    { $lt: ["$call_duration", 120] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          longCalls: {
            $sum: { $cond: [{ $gte: ["$call_duration", 120] }, 1, 0] },
          },
          billingFailures: {
            $sum: { $cond: [{ $ne: ["$billing_status", "completed"] }, 1, 0] },
          },
          totalRevenueLoss: {
            $sum: {
              $cond: [
                { $ne: ["$billing_status", "completed"] },
                "$call_charged",
                0,
              ],
            },
          },
        },
      },
      {
        $project: {
          totalAcceptedCalls: 1,
          veryShortCalls: 1,
          shortCalls: 1,
          mediumCalls: 1,
          longCalls: 1,
          billingFailures: 1,
          totalRevenueLoss: 1,
          veryShortRate: {
            $cond: [
              { $gt: ["$totalAcceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$veryShortCalls", "$totalAcceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          shortCallRate: {
            $cond: [
              { $gt: ["$totalAcceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$shortCalls", "$totalAcceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
          totalDropOffRate: {
            $cond: [
              { $gt: ["$totalAcceptedCalls", 0] },
              {
                $multiply: [
                  {
                    $divide: [
                      { $add: ["$veryShortCalls", "$shortCalls"] },
                      "$totalAcceptedCalls",
                    ],
                  },
                  100,
                ],
              },
              0,
            ],
          },
          billingFailureRate: {
            $cond: [
              { $gt: ["$totalAcceptedCalls", 0] },
              {
                $multiply: [
                  { $divide: ["$billingFailures", "$totalAcceptedCalls"] },
                  100,
                ],
              },
              0,
            ],
          },
        },
      },
    ]);

    res.json({
      success: true,
      data: dropOffAnalysis[0] || {},
      filters: { timeframe, call_type },
    });
  } catch (error) {
    console.error("Drop-off analysis error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// UTILITY FUNCTIONS
function calculateQualityScore(callStatus, billingStatus, avgDuration) {
  let score = 0;

  // Base score for call status
  switch (callStatus) {
    case "accepted":
      score += 70;
      break;
    case "ringing":
      score += 20;
      break;
    case "ongoing":
      score += 60;
      break;
    default:
      score += 0;
  }

  // Additional score for billing status
  switch (billingStatus) {
    case "completed":
      score += 30;
      break;
    case "pending":
      score += 10;
      break;
    default:
      score += 0;
  }

  // Bonus for longer calls (indicates engagement)
  if (avgDuration > 120) score += 5;
  else if (avgDuration > 60) score += 3;
  else if (avgDuration > 30) score += 1;

  return Math.min(100, score); // Cap at 100
}

// ==========================================
// 📈 TREND ANALYSIS APIs (Page 6)
// ==========================================

/**
 * GET /api/v1/analytics/trends/growth
 * Growth trend analysis
 * Frontend: Trends analytics page
 */
router.get("/trends/growth", async (req, res) => {
  try {
    const { timeframe = "90d", metric = "calls" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    let groupStage;
    switch (metric) {
      case "revenue":
        groupStage = { totalMetric: { $sum: "$call_charged" } };
        break;
      case "users":
        groupStage = { uniqueUsers: { $addToSet: "$user_id" } };
        break;
      default:
        groupStage = { totalMetric: { $sum: 1 } };
    }

    const trendData = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
          },
          ...groupStage,
        },
      },
      {
        $addFields: {
          finalMetric:
            metric === "users" ? { $size: "$uniqueUsers" } : "$totalMetric",
        },
      },
      { $sort: { _id: 1 } },
    ]);

    console.log("trendData", trendData);

    res.json({
      success: true,
      data: trendData,
      metric,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 🔍 SEARCH & FILTER APIs
// ==========================================

/**
 * GET /api/v1/analytics/search/calls
 * Advanced call search with filters
 * Frontend: Search/filter functionality across pages
 */
router.get("/search/calls", async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;

    const skip = (page - 1) * limit;
    const matchQuery = buildSearchQuery(req.query);

    const searchResults = await CallHistory.aggregate([
      { $match: matchQuery },
      { $sort: { call_recieved_at: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) },
      {
        $lookup: {
          from: "users",
          localField: "user_id",
          foreignField: "user_id",
          as: "userDetails",
        },
      },
      {
        $lookup: {
          from: "professionals",
          localField: "professional_id",
          foreignField: "professional_id",
          as: "professionalDetails",
        },
      },
    ]);

    const totalCount = await CallHistory.countDocuments(matchQuery);

    console.log("searchResults", searchResults);
    console.log("totalCount", totalCount);

    res.json({
      success: true,
      data: searchResults,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: totalCount,
        pages: Math.ceil(totalCount / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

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

function getGroupByFormat(granularity) {
  switch (granularity) {
    case "hourly":
      return {
        year: { $year: "$call_recieved_at" },
        month: { $month: "$call_recieved_at" },
        day: { $dayOfMonth: "$call_recieved_at" },
        hour: { $hour: "$call_recieved_at" },
      };
    case "daily":
      return {
        $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
      };
    case "weekly":
      return {
        year: { $year: "$call_recieved_at" },
        week: { $week: "$call_recieved_at" },
      };
    case "monthly":
      return {
        year: { $year: "$call_recieved_at" },
        month: { $month: "$call_recieved_at" },
      };
    default:
      return {
        $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
      };
  }
}

function buildSearchQuery(queryParams) {
  const query = {};

  if (queryParams.user_id) query.user_id = parseInt(queryParams.user_id);
  if (queryParams.professional_id)
    query.professional_id = parseInt(queryParams.professional_id);
  if (queryParams.call_status) query.call_status = queryParams.call_status;

  if (queryParams.date_from || queryParams.date_to) {
    query.call_recieved_at = {};
    if (queryParams.date_from)
      query.call_recieved_at.$gte = new Date(queryParams.date_from);
    if (queryParams.date_to)
      query.call_recieved_at.$lte = new Date(queryParams.date_to);
  }

  if (queryParams.min_duration || queryParams.max_duration) {
    query.call_duration = {};
    if (queryParams.min_duration)
      query.call_duration.$gte = parseInt(queryParams.min_duration);
    if (queryParams.max_duration)
      query.call_duration.$lte = parseInt(queryParams.max_duration);
  }

  if (queryParams.min_amount || queryParams.max_amount) {
    query.call_charged = {};
    if (queryParams.min_amount)
      query.call_charged.$gte = parseFloat(queryParams.min_amount);
    if (queryParams.max_amount)
      query.call_charged.$lte = parseFloat(queryParams.max_amount);
  }

  return query;
}

function formatOverviewData(data) {
  return {
    totalCalls: data.totalCalls[0]?.count || 0,
    totalRevenue: data.totalRevenue[0]?.total || 0,
    totalDuration: data.totalDuration[0]?.total || 0,
    avgCallDuration: Math.round(data.avgCallDuration[0]?.avg || 0),
    totalTax: data.totalTax[0]?.total || 0,
    uniqueUsers: data.uniqueUsers[0]?.count || 0,
    uniqueProfessionals: data.uniqueProfessionals[0]?.count || 0,
  };
}

// ==========================================
// ADVANCED ANALYTICS & BUSINESS INTELLIGENCE APIs
// Optimized for business insights and predictions
// ==========================================

// ==========================================
// 🤖 PREDICTIVE ANALYTICS APIs (Page 7)
// ==========================================

/**
 * GET /api/v1/analytics/predictions/churn-risk
 * Identify users at risk of churning
 * Frontend: Churn prevention dashboard
 */
router.get("/predictions/churn-risk", async (req, res) => {
  try {
    const { risk_level = "high", limit = 100 } = req.query;
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const churnRiskUsers = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: {
            $gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000),
          },
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          lastCallDate: { $max: "$call_recieved_at" },
          firstCallDate: { $min: "$call_recieved_at" },
          callsLast30Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", thirtyDaysAgo] }, 1, 0],
            },
          },
          callsLast7Days: {
            $sum: {
              $cond: [{ $gte: ["$call_recieved_at", sevenDaysAgo] }, 1, 0],
            },
          },
        },
      },
      {
        $addFields: {
          daysSinceLastCall: {
            $divide: [
              { $subtract: [now, "$lastCallDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
          totalLifetimeDays: {
            $divide: [
              { $subtract: [now, "$firstCallDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
          churnScore: {
            $add: [
              {
                $multiply: [
                  {
                    $divide: [
                      { $subtract: [now, "$lastCallDate"] },
                      1000 * 60 * 60 * 24,
                    ],
                  },
                  0.4,
                ],
              },
              {
                $multiply: [
                  { $max: [0, { $subtract: [5, "$callsLast30Days"] }] },
                  0.3,
                ],
              },
              {
                $multiply: [
                  { $max: [0, { $subtract: [2, "$callsLast7Days"] }] },
                  0.3,
                ],
              },
            ],
          },
        },
      },
      {
        $match: {
          churnScore:
            risk_level === "high"
              ? { $gte: 7 }
              : risk_level === "medium"
              ? { $gte: 4, $lt: 7 }
              : { $gte: 2, $lt: 4 },
        },
      },
      { $sort: { churnScore: -1 } },
      // { $limit: parseInt(limit) },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "user_id",
          as: "userDetails",
        },
      },
    ]);

    res.json({
      success: true,
      data: churnRiskUsers,
      risk_level,
      total_at_risk: churnRiskUsers.length,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/predictions/revenue-forecast
 * Revenue forecasting based on historical data
 * Frontend: Revenue prediction dashboard
 */
router.get("/predictions/revenue-forecast", async (req, res) => {
  try {
    const { period = "30d" } = req.query;
    const now = new Date();
    const pastPeriods = period === "30d" ? 90 : period === "7d" ? 21 : 180;

    const historicalData = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: {
            $gte: new Date(now.getTime() - pastPeriods * 24 * 60 * 60 * 1000),
          },
          call_status: "accepted",
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
          },
          dailyRevenue: { $sum: "$call_charged" },
          dailyCalls: { $sum: 1 },
          uniqueUsers: { $addToSet: "$user_id" },
        },
      },
      {
        $addFields: {
          uniqueUserCount: { $size: "$uniqueUsers" },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Simple linear regression for forecasting
    const forecast = calculateRevenueForecast(historicalData, period);

    res.json({
      success: true,
      data: {
        historical: historicalData,
        forecast: forecast,
        confidence_level: "75%",
      },
      period,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/** //
 * GET /api/v1/analytics/predictions/professional-performance
 * Predict which professionals will perform well
 * Frontend: Professional recommendation engine
 */
// router.get("/predictions/professional-performance", async (req, res) => {
//   try {
//     const { metric = "earnings", timeframe = "30d" } = req.query;
//     const dateFilter = getDateFilter(timeframe);

//     // Debug logs
//     console.log("Date filter:", dateFilter);
//     console.log("Timeframe:", timeframe);

//     // Check if we have any documents at all
//     const totalDocs = await CallHistory.countDocuments();
//     console.log("Total documents in collection:", totalDocs);

//     // Check accepted calls without date filter
//     const acceptedCalls = await CallHistory.countDocuments({
//       call_status: "accepted",
//     });
//     console.log("Total accepted calls:", acceptedCalls);

//     // Check accepted calls with date filter
//     const acceptedCallsWithDate = await CallHistory.countDocuments({
//       call_recieved_at: dateFilter,
//       call_status: "accepted",
//     });
//     console.log("Accepted calls matching date filter:", acceptedCallsWithDate);

//     // If no matches, try a broader date range
//     if (acceptedCallsWithDate === 0) {
//       console.log("No matches found. Checking sample dates...");
//       const sampleDates = await CallHistory.find(
//         {},
//         { call_recieved_at: 1 }
//       ).limit(5);
//       console.log(
//         "Sample dates from DB:",
//         sampleDates.map((d) => d.call_recieved_at)
//       );
//     }

//     const performancePrediction = await CallHistory.aggregate([
//       { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
//       {
//         $group: {
//           _id: "$professional_id",
//           professionalName: { $first: "$professional_name" },
//           totalCalls: { $sum: 1 },
//           // Fixed the typo here - make sure this matches your DB field
//           totalEarnings: { $sum: "$amount_added_to_professional" },
//           avgCallDuration: { $avg: "$call_duration" },
//           uniqueUsers: { $addToSet: "$user_id" },
//           callsThisWeek: {
//             $sum: {
//               $cond: [
//                 {
//                   $gte: [
//                     "$call_recieved_at",
//                     new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
//                   ],
//                 },
//                 1,
//                 0,
//               ],
//             },
//           },
//         },
//       },
//       {
//         $addFields: {
//           uniqueUserCount: { $size: "$uniqueUsers" },
//           growthTrend: {
//             $divide: ["$callsThisWeek", { $max: [1, "$totalCalls"] }],
//           },
//           performanceScore: {
//             $add: [
//               { $multiply: [{ $ifNull: ["$totalEarnings", 0] }, 0.4] },
//               { $multiply: [{ $ifNull: ["$totalCalls", 0] }, 0.3] },
//               { $multiply: [{ $ifNull: ["$avgCallDuration", 0] }, 0.2] },
//               { $multiply: [{ $ifNull: ["$uniqueUserCount", 0] }, 0.1] },
//             ],
//           },
//         },
//       },
//       { $sort: { performanceScore: -1 } },
//     ]);

//     console.log("Aggregation result count:", performancePrediction.length);
//     console.log("First result:", performancePrediction[0]);

//     res.json({
//       success: true,
//       data: performancePrediction,
//       metric,
//       timeframe,
//       debug: {
//         totalDocs,
//         acceptedCalls,
//         acceptedCallsWithDate,
//         resultCount: performancePrediction.length,
//       },
//     });
//   } catch (error) {
//     console.error("Aggregation error:", error);
//     res.status(500).json({ success: false, error: error.message });
//   }
// });

// ==========================================
// 📊 COHORT ANALYSIS APIs (Page 8)
// ==========================================

router.get("/predictions/professional-performance", async (req, res) => {
  try {
    const { metric = "earnings", timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    // Debug logs
    console.log("Date filter:", dateFilter);
    console.log("Timeframe:", timeframe);

    // Check if we have any documents at all
    const totalDocs = await CallHistory.countDocuments();
    console.log("Total documents in collection:", totalDocs);

    // Check accepted calls without date filter
    const acceptedCalls = await CallHistory.countDocuments({
      call_status: "accepted",
    });
    console.log("Total accepted calls:", acceptedCalls);

    // Check accepted calls with date filter
    const acceptedCallsWithDate = await CallHistory.countDocuments({
      call_recieved_at: dateFilter,
      call_status: "accepted",
    });
    console.log("Accepted calls matching date filter:", acceptedCallsWithDate);

    // If no matches, try a broader date range
    if (acceptedCallsWithDate === 0) {
      console.log("No matches found. Checking sample dates...");
      const sampleDates = await CallHistory.find(
        {},
        { call_recieved_at: 1 }
      ).limit(5);
      console.log(
        "Sample dates from DB:",
        sampleDates.map((d) => d.call_recieved_at)
      );
    }

    const performancePrediction = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          totalCalls: { $sum: 1 },
          // Fixed the typo here - make sure this matches your DB field
          totalEarnings: { $sum: "$amount_added_to_professional" },
          avgCallDuration: { $avg: "$call_duration" },
          uniqueUsers: { $addToSet: "$user_id" },
          callsThisWeek: {
            $sum: {
              $cond: [
                {
                  $gte: [
                    "$call_recieved_at",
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
      {
        $addFields: {
          uniqueUserCount: { $size: "$uniqueUsers" },
          growthTrend: {
            $divide: ["$callsThisWeek", { $max: [1, "$totalCalls"] }],
          },
          // Debug fields to see what's happening
          debugEarnings: { $ifNull: ["$totalEarnings", 0] },
          debugCalls: { $ifNull: ["$totalCalls", 0] },
          debugDuration: { $ifNull: ["$avgCallDuration", 0] },
          debugUsers: { $ifNull: [{ $size: "$uniqueUsers" }, 0] },

          // Calculate each component separately
          earningsComponent: {
            $multiply: [{ $ifNull: ["$totalEarnings", 0] }, 0.4],
          },
          callsComponent: { $multiply: [{ $ifNull: ["$totalCalls", 0] }, 0.3] },
          durationComponent: {
            $multiply: [{ $ifNull: ["$avgCallDuration", 0] }, 0.2],
          },
          usersComponent: {
            $multiply: [{ $ifNull: [{ $size: "$uniqueUsers" }, 0] }, 0.1],
          },

          performanceScore: {
            $add: [
              { $multiply: [{ $ifNull: ["$totalEarnings", 0] }, 0.4] },
              { $multiply: [{ $ifNull: ["$totalCalls", 0] }, 0.3] },
              { $multiply: [{ $ifNull: ["$avgCallDuration", 0] }, 0.2] },
              { $multiply: [{ $ifNull: [{ $size: "$uniqueUsers" }, 0] }, 0.1] },
            ],
          },
        },
      },
      { $sort: { performanceScore: -1 } },
    ]);

    console.log("Aggregation result count:", performancePrediction.length);
    console.log("First result:", performancePrediction[0]);

    res.json({
      success: true,
      data: performancePrediction,
      metric,
      timeframe,
      debug: {
        totalDocs,
        acceptedCalls,
        acceptedCallsWithDate,
        resultCount: performancePrediction.length,
      },
    });
  } catch (error) {
    console.error("Aggregation error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});
/**
 * GET /api/v1/analytics/cohorts/user-retention
 * User cohort retention analysis
 * Frontend: Cohort analysis dashboard
 */
router.get("/cohorts/user-retention", async (req, res) => {
  try {
    const { cohort_period = "monthly" } = req.query;

    const cohortAnalysis = await CallHistory.aggregate([
      { $match: { call_status: "ended" } },
      {
        $group: {
          _id: "$user_id",
          firstCallDate: { $min: "$call_recieved_at" },
          allCallDates: { $push: "$call_recieved_at" },
        },
      },
      {
        $addFields: {
          cohortMonth: {
            $dateToString: {
              format: cohort_period === "weekly" ? "%Y-W%U" : "%Y-%m",
              date: "$firstCallDate",
            },
          },
        },
      },
      {
        $unwind: "$allCallDates",
      },
      {
        $addFields: {
          callMonth: {
            $dateToString: {
              format: cohort_period === "weekly" ? "%Y-W%U" : "%Y-%m",
              date: "$allCallDates",
            },
          },
          periodsDiff: {
            $subtract: [
              {
                $toInt: {
                  $substr: [
                    {
                      $dateToString: { format: "%Y%m", date: "$allCallDates" },
                    },
                    0,
                    6,
                  ],
                },
              },
              {
                $toInt: {
                  $substr: [
                    {
                      $dateToString: { format: "%Y%m", date: "$firstCallDate" },
                    },
                    0,
                    6,
                  ],
                },
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: {
            cohort: "$cohortMonth",
            period: "$periodsDiff",
          },
          userCount: { $addToSet: "$_id" },
        },
      },
      {
        $addFields: {
          userCountSize: { $size: "$userCount" },
        },
      },
      {
        $group: {
          _id: "$_id.cohort",
          retentionData: {
            $push: {
              period: "$_id.period",
              userCount: "$userCountSize",
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      data: cohortAnalysis,
      cohort_period,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/cohorts/revenue-progression
 * Revenue progression by user cohorts
 * Frontend: Revenue cohort analysis
 */
router.get("/cohorts/revenue-progression", async (req, res) => {
  try {
    const revenueCohorts = await CallHistory.aggregate([
      { $match: { call_status: "ended" } },
      {
        $group: {
          _id: "$user_id",
          firstCallDate: { $min: "$call_recieved_at" },
          monthlySpending: {
            $push: {
              month: {
                $dateToString: { format: "%Y-%m", date: "$call_recieved_at" },
              },
              amount: "$amount_deducted_from_user",
            },
          },
        },
      },
      {
        $addFields: {
          cohortMonth: {
            $dateToString: { format: "%Y-%m", date: "$firstCallDate" },
          },
        },
      },
      {
        $unwind: "$monthlySpending",
      },
      {
        $group: {
          _id: {
            cohort: "$cohortMonth",
            spendingMonth: "$monthlySpending.month",
          },
          totalRevenue: { $sum: "$monthlySpending.amount" },
          userCount: { $addToSet: "$_id" },
        },
      },
      {
        $addFields: {
          avgRevenuePerUser: {
            $divide: ["$totalRevenue", { $size: "$userCount" }],
          },
        },
      },
      {
        $group: {
          _id: "$_id.cohort",
          monthlyProgression: {
            $push: {
              month: "$_id.spendingMonth",
              totalRevenue: "$totalRevenue",
              avgRevenuePerUser: "$avgRevenuePerUser",
              userCount: { $size: "$userCount" },
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      success: true,
      data: revenueCohorts,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 💡 BUSINESS INSIGHTS APIs (Page 9)
// ==========================================

/**
 * GET /api/v1/analytics/insights/peak-optimization
 * Identify optimal times for operations
 * Frontend: Operations optimization dashboard
 */
router.get("/insights/peak-optimization", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const peakAnalysis = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $facet: {
          hourlyPatterns: [
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                callCount: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                avgDuration: { $avg: "$call_duration" },
                uniqueUsers: { $addToSet: "$user_id" },
              },
            },
            {
              $addFields: {
                uniqueUserCount: { $size: "$uniqueUsers" },
                revenuePerCall: { $divide: ["$totalRevenue", "$callCount"] },
              },
            },
            { $sort: { _id: 1 } },
          ],
          weeklyPatterns: [
            {
              $group: {
                _id: { $dayOfWeek: "$call_recieved_at" },
                callCount: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                avgDuration: { $avg: "$call_duration" },
              },
            },
            { $sort: { _id: 1 } },
          ],
          professionalAvailability: [
            {
              $group: {
                _id: {
                  hour: { $hour: "$call_recieved_at" },
                  professionalId: "$professional_id",
                },
                callCount: { $sum: 1 },
              },
            },
            {
              $group: {
                _id: "$_id.hour",
                activeProfessionals: { $sum: 1 },
                totalCalls: { $sum: "$callCount" },
              },
            },
            {
              $addFields: {
                callsPerProfessional: {
                  $divide: ["$totalCalls", "$activeProfessionals"],
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]);

    res.json({
      success: true,
      data: {
        hourlyPatterns: peakAnalysis[0].hourlyPatterns,
        weeklyPatterns: peakAnalysis[0].weeklyPatterns,
        professionalAvailability: peakAnalysis[0].professionalAvailability,
        recommendations: generatePeakOptimizationRecommendations(
          peakAnalysis[0]
        ),
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/insights/user-journey
 * Analyze user journey and behavior patterns
 * Frontend: User behavior insights dashboard
 */
router.get("/insights/user-journey", async (req, res) => {
  try {
    const { user_segment = "all", timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const userJourneyAnalysis = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          callSequence: {
            $push: {
              date: "$call_recieved_at",
              professionalId: "$professional_id",
              duration: "$call_duration",
              amount: "$amount_deducted_from_user",
            },
          },
          totalCalls: { $sum: 1 },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
        },
      },
      {
        $addFields: {
          userLifetimeDays: {
            $divide: [
              { $subtract: ["$lastCall", "$firstCall"] },
              1000 * 60 * 60 * 24,
            ],
          },
          uniqueProfessionalCount: { $size: "$uniqueProfessionals" },
          avgSpentPerCall: { $divide: ["$totalSpent", "$totalCalls"] },
          callFrequency: {
            $cond: [
              {
                $gt: [
                  {
                    $divide: [
                      { $subtract: ["$lastCall", "$firstCall"] },
                      1000 * 60 * 60 * 24,
                    ],
                  },
                  0,
                ],
              },
              {
                $divide: [
                  "$totalCalls",
                  {
                    $divide: [
                      { $subtract: ["$lastCall", "$firstCall"] },
                      1000 * 60 * 60 * 24,
                    ],
                  },
                ],
              },
              0,
            ],
          },
        },
      },
      {
        $addFields: {
          userSegment: {
            $switch: {
              branches: [
                { case: { $gte: ["$totalSpent", 5000] }, then: "high_value" },
                { case: { $gte: ["$totalSpent", 1000] }, then: "medium_value" },
                { case: { $gte: ["$totalCalls", 5] }, then: "frequent_user" },
                { case: { $eq: ["$totalCalls", 1] }, then: "one_time_user" },
              ],
              default: "low_value",
            },
          },
        },
      },
      {
        $match: user_segment !== "all" ? { userSegment: user_segment } : {},
      },
      { $sort: { totalSpent: -1 } },
      { $limit: 500 },
    ]);

    res.json({
      success: true,
      data: userJourneyAnalysis,
      user_segment,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 🎯 MARKETING ANALYTICS APIs (Page 10)
// ==========================================

/**
 * GET /api/v1/analytics/marketing/campaign-effectiveness
 * Analyze marketing campaign effectiveness
 * Frontend: Marketing analytics dashboard
 */
router.get("/marketing/campaign-effectiveness", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const campaignAnalysis = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "ended" } },
      {
        $lookup: {
          from: "users",
          localField: "user_id",
          foreignField: "user_id",
          as: "userData",
        },
      },
      {
        $addFields: {
          userCreatedAt: { $arrayElemAt: ["$userData.created_at", 0] },
          isNewUser: {
            $lte: [
              { $arrayElemAt: ["$userData.created_at", 0] },
              { $add: ["$call_recieved_at", -7 * 24 * 60 * 60 * 1000] },
            ],
          },
        },
      },
      {
        $facet: {
          newUserAcquisition: [
            { $match: { isNewUser: true } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$call_recieved_at",
                  },
                },
                newUsers: { $addToSet: "$user_id" },
                newUserRevenue: { $sum: "$call_charged" },
              },
            },
            {
              $addFields: {
                newUserCount: { $size: "$newUsers" },
              },
            },
            { $sort: { _id: 1 } },
          ],
          userActivation: [
            {
              $group: {
                _id: "$user_id",
                firstCallDate: { $min: "$call_recieved_at" },
                callsInFirst7Days: {
                  $sum: {
                    $cond: [
                      {
                        $lte: [
                          "$call_recieved_at",
                          {
                            $add: [
                              { $min: "$call_recieved_at" },
                              7 * 24 * 60 * 60 * 1000,
                            ],
                          },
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
              $group: {
                _id: null,
                totalUsers: { $sum: 1 },
                activatedUsers: {
                  $sum: {
                    $cond: [{ $gte: ["$callsInFirst7Days", 2] }, 1, 0],
                  },
                },
              },
            },
            {
              $addFields: {
                activationRate: { $divide: ["$activatedUsers", "$totalUsers"] },
              },
            },
          ],
        },
      },
    ]);

    res.json({
      success: true,
      data: campaignAnalysis[0],
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/** ((Page 11))
 * GET /api/v1/analytics/marketing/professional-promotion
 * Identify professionals to promote in marketing
 * Frontend: Professional promotion recommendations
 */
router.get("/marketing/professional-promotion", async (req, res) => {
  try {
    const { criteria = "revenue", timeframe = "30d", limit = 20 } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const promotionCandidates = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "ended" } },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          totalCalls: { $sum: 1 },
          totalRevenue: { $sum: "$call_charged" },
          totalEarnings: { $sum: "$amount_added_to_professionl" },
          uniqueUsers: { $addToSet: "$user_id" },
          avgCallDuration: { $avg: "$call_duration" },
          avgRevenuePerCall: { $avg: "$call_charged" },
          repeatUsers: {
            $sum: {
              $cond: [
                {
                  $gt: [
                    { $size: { $setIntersection: [["$user_id"], "$user_id"] } },
                    1,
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
          uniqueUserCount: { $size: "$uniqueUsers" },
          userRetentionRate: { $divide: ["$repeatUsers", "$uniqueUsers"] },
          promotionScore: {
            $switch: {
              branches: [
                {
                  case: { $eq: [criteria, "revenue"] },
                  then: { $multiply: ["$totalRevenue", 0.6] },
                },
                {
                  case: { $eq: [criteria, "engagement"] },
                  then: {
                    $add: [
                      { $multiply: ["$avgCallDuration", 0.4] },
                      { $multiply: ["$uniqueUserCount", 0.6] },
                    ],
                  },
                },
                {
                  case: { $eq: [criteria, "retention"] },
                  then: { $multiply: ["$userRetentionRate", 100] },
                },
              ],
              default: "$totalRevenue",
            },
          },
        },
      },
      { $sort: { promotionScore: -1 } },
      { $limit: parseInt(limit) },
      {
        $lookup: {
          from: "professionals",
          localField: "_id",
          foreignField: "professional_id",
          as: "professionalDetails",
        },
      },
    ]);

    res.json({
      success: true,
      data: promotionCandidates,
      criteria,
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 🚨 ANOMALY DETECTION APIs (Page 12)
// ==========================================

/**
 * GET /api/v1/analytics/anomalies/revenue-drops
 * Detect unusual drops in revenue
 * Frontend: Anomaly detection dashboard
 */
router.get("/anomalies/revenue-drops", async (req, res) => {
  try {
    const { sensitivity = "medium", timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const revenueData = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$call_recieved_at" },
          },
          dailyRevenue: { $sum: "$call_charged" },
          dailyCalls: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const anomalies = detectRevenueAnomalies(revenueData, sensitivity);

    res.json({
      success: true,
      data: {
        dailyData: revenueData,
        anomalies: anomalies,
        sensitivity,
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/** (Page 13)
 * GET /api/v1/analytics/anomalies/call-patterns
 * Detect unusual call patterns
 * Frontend: Call pattern anomaly detection
 */
router.get("/anomalies/call-patterns", async (req, res) => {
  try {
    const { pattern_type = "duration", timeframe = "7d" } = req.query;
    const dateFilter = getDateFilter(timeframe);

    const patternAnalysis = await CallHistory.aggregate([
      { $match: { call_recieved_at: dateFilter, call_status: "accepted" } },
      {
        $facet: {
          durationAnomalies: [
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                avgDuration: { $avg: "$call_duration" },
                callCount: { $sum: 1 },
                durations: { $push: "$call_duration" },
              },
            },
          ],
          frequencyAnomalies: [
            {
              $group: {
                _id: {
                  date: {
                    $dateToString: {
                      format: "%Y-%m-%d",
                      date: "$call_recieved_at",
                    },
                  },
                  hour: { $hour: "$call_recieved_at" },
                },
                callCount: { $sum: 1 },
              },
            },
            {
              $group: {
                _id: "$_id.date",
                hourlyPattern: {
                  $push: {
                    hour: "$_id.hour",
                    calls: "$callCount",
                  },
                },
                totalDailyCalls: { $sum: "$callCount" },
              },
            },
          ],
          userBehaviorAnomalies: [
            {
              $group: {
                _id: "$user_id",
                callCount: { $sum: 1 },
                totalSpent: { $sum: "$amount_deducted_from_user" },
                avgCallDuration: { $avg: "$call_duration" },
                callTimes: { $push: { $hour: "$call_recieved_at" } },
              },
            },
            {
              $match: {
                $or: [
                  { callCount: { $gte: 50 } }, // Unusually high call frequency
                  { totalSpent: { $gte: 10000 } }, // Unusually high spending
                  { avgCallDuration: { $gte: 3600 } }, // Unusually long calls (1 hour+)
                ],
              },
            },
          ],
        },
      },
    ]);

    const selectedAnomalies =
      pattern_type === "duration"
        ? patternAnalysis[0].durationAnomalies
        : pattern_type === "frequency"
        ? patternAnalysis[0].frequencyAnomalies
        : patternAnalysis[0].userBehaviorAnomalies;

    res.json({
      success: true,
      data: selectedAnomalies,
      pattern_type,
      timeframe,
      anomaly_threshold: getAnomalyThreshold(pattern_type),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 📈 REAL-TIME METRICS APIs (Page 14)
// ==========================================

/**
 * GET /api/v1/analytics/realtime/live-metrics
 * Get real-time business metrics
 * Frontend: Real-time dashboard
 */
router.get("/realtime/live-metrics", async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const lastHour = new Date(now.getTime() - 60 * 60 * 1000);

    const liveMetrics = await CallHistory.aggregate([
      {
        $facet: {
          todayStats: [
            {
              $match: {
                call_recieved_at: { $gte: todayStart },
                call_status: "accepted",
                billing_status: "completed",
              },
            },
            {
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                uniqueUsers: { $addToSet: "$user_id" },
                uniqueProfessionals: { $addToSet: "$professional_id" },
                avgCallDuration: { $avg: "$call_duration" },
              },
            },
          ],
          yesterdayStats: [
            {
              $match: {
                call_recieved_at: { $gte: yesterdayStart, $lt: todayStart },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                uniqueUsers: { $addToSet: "$user_id" },
              },
            },
          ],
          lastHourStats: [
            {
              $match: {
                call_recieved_at: { $gte: lastHour },
                call_status: "accepted",
              },
            },
            {
              $group: {
                _id: null,
                callsLastHour: { $sum: 1 },
                revenueLastHour: { $sum: "$call_charged" },
              },
            },
          ],
          activeCalls: [
            { $match: { call_status: { $in: ["ongoing", "connecting"] } } },
            {
              $group: {
                _id: null,
                activeCallCount: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);

    const today = liveMetrics[0].todayStats[0] || {};
    const yesterday = liveMetrics[0].yesterdayStats[0] || {};
    const lastHours = liveMetrics[0].lastHourStats[0] || {};
    const active = liveMetrics[0].activeCalls[0] || {};

    res.json({
      success: true,
      data: {
        current: {
          totalCalls: today.totalCalls || 0,
          totalRevenue: today.totalRevenue || 0,
          uniqueUsers: today.uniqueUsers ? today.uniqueUsers.length : 0,
          activeProfessionals: today.uniqueProfessionals
            ? today.uniqueProfessionals.length
            : 0,
          avgCallDuration: today.avgCallDuration || 0,
          activeCalls: active.activeCallCount || 0,
        },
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
        },
        recent: {
          callsLastHour: lastHours.callsLastHour || 0,
          revenueLastHour: lastHours.revenueLastHour || 0,
        },
      },
      timestamp: now.toISOString(),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function getISTMidnight(offsetDays = 0) {
  const now = new Date();
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

  const nowIST = new Date(now.getTime() + IST_OFFSET_MS);
  const midnightIST = new Date(
    nowIST.getFullYear(),
    nowIST.getMonth(),
    nowIST.getDate() + offsetDays
  );

  return new Date(midnightIST.getTime() - IST_OFFSET_MS);
}

/** (Page 15) (remaining ui)
 * GET /api/v1/analytics/realtime/trending-professionals
 * Get currently trending professionals
 * Frontend: Trending professionals widget
 */
router.get("/realtime/trending-professionals", async (req, res) => {
  try {
    const { timeframe = "2h", limit = 10 } = req.query;
    const now = new Date();
    const timeframeDuration =
      timeframe === "1h" ? 1 : timeframe === "2h" ? 2 : 6;
    const startTime = new Date(
      now.getTime() - timeframeDuration * 60 * 60 * 1000
    );

    const trendingProfessionals = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: { $gte: startTime },
          call_status: "ended",
        },
      },
      {
        $group: {
          _id: "$professional_id",
          professionalName: { $first: "$professional_name" },
          recentCalls: { $sum: 1 },
          recentRevenue: { $sum: "$call_charged" },
          uniqueUsers: { $addToSet: "$user_id" },
          avgCallDuration: { $avg: "$call_duration" },
        },
      },
      {
        $addFields: {
          uniqueUserCount: { $size: "$uniqueUsers" },
          trendingScore: {
            $add: [
              { $multiply: ["$recentCalls", 0.4] },
              { $multiply: ["$recentRevenue", 0.001] }, // Scale down revenue
              { $multiply: [{ $size: "$uniqueUsers" }, 0.5] },
              { $multiply: ["$avgCallDuration", 0.0001] }, // Scale down duration
            ],
          },
        },
      },
      { $sort: { trendingScore: -1 } },
      { $limit: parseInt(limit) },
      {
        $lookup: {
          from: "professionals",
          localField: "_id",
          foreignField: "professional_id",
          as: "professionalDetails",
        },
      },
    ]);

    res.json({
      success: true,
      data: trendingProfessionals,
      timeframe,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function calculateRevenueForecast(historicalData, period) {
  if (historicalData.length < 3) {
    return { error: "Insufficient data for forecasting" };
  }

  // Simple linear regression
  const revenues = historicalData.map((d) => d.dailyRevenue);
  const n = revenues.length;
  const x = Array.from({ length: n }, (_, i) => i);
  const y = revenues;

  const sumX = x.reduce((a, b) => a + b, 0);
  const sumY = y.reduce((a, b) => a + b, 0);
  const sumXY = x.reduce((acc, xi, i) => acc + xi * y[i], 0);
  const sumXX = x.reduce((acc, xi) => acc + xi * xi, 0);

  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;

  const forecastDays = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const forecast = [];

  for (let i = 0; i < forecastDays; i++) {
    const futureValue = intercept + slope * (n + i);
    forecast.push({
      day: i + 1,
      predicted_revenue: Math.max(0, futureValue), // Ensure non-negative
      confidence: Math.max(0.5, 0.9 - i * 0.02), // Decreasing confidence over time
    });
  }

  return forecast;
}

function generatePricingInsights(pricingData) {
  const insights = [];

  // Find most profitable price range
  const mostProfitable = pricingData.reduce((max, current) =>
    current.totalRevenue > max.totalRevenue ? current : max
  );

  insights.push({
    type: "most_profitable_range",
    message: `Price range ${mostProfitable._id} generates the highest revenue (${mostProfitable.totalRevenue}).`,
    data: mostProfitable,
  });

  // Find best conversion rate
  const bestConversion = pricingData.reduce((max, current) =>
    current.callsPerProfessional > max.callsPerProfessional ? current : max
  );

  insights.push({
    type: "best_conversion",
    message: `Price range ${bestConversion._id} has the highest calls per professional ratio.`,
    data: bestConversion,
  });

  return insights;
}

function detectRevenueAnomalies(revenueData, sensitivity) {
  if (revenueData.length < 7) return [];

  const revenues = revenueData.map((d) => d.dailyRevenue);
  const mean = revenues.reduce((a, b) => a + b, 0) / revenues.length;
  const variance =
    revenues.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) /
    revenues.length;
  const stdDev = Math.sqrt(variance);

  const threshold =
    sensitivity === "high" ? 1.5 : sensitivity === "medium" ? 2 : 2.5;

  return revenueData
    .filter((data, index) => {
      const zScore = Math.abs(data.dailyRevenue - mean) / stdDev;
      return zScore > threshold;
    })
    .map((anomaly) => ({
      ...anomaly,
      anomaly_type:
        anomaly.dailyRevenue < mean ? "revenue_drop" : "revenue_spike",
      severity:
        Math.abs(anomaly.dailyRevenue - mean) / stdDev > 3 ? "high" : "medium",
    }));
}

function getAnomalyThreshold(patternType) {
  const thresholds = {
    duration: { min: 3600, max: 7200 }, // 1-2 hours
    frequency: { daily_max: 100 },
    behavior: { spending_max: 10000, calls_max: 50 },
  };
  return thresholds[patternType] || thresholds.duration;
}

function calculatePercentageChange(current, previous) {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

module.exports = router;
