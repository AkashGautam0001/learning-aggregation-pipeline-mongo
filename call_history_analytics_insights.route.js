const { CallHistory } = require("../models/call_history_model");
const express = require("express");
const router = express.Router();
const { getTodayISTCustomRange } = require("./stats_route");
const { getAppQuery } = require("../utils/helper");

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
 * GET /api/v1/analytics/insights/peak-optimization
 * Enhanced peak optimization with completed calls only
 * Frontend: Operations optimization dashboard
 */
router.get("/insights/peak-optimization", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const peakAnalysis = await CallHistory.aggregate([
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
          hourlyPatterns: [
            {
              $group: {
                _id: { $hour: "$call_recieved_at" },
                callCount: { $sum: 1 },
                totalRevenue: { $sum: "$call_charged" },
                avgDuration: { $avg: "$call_duration" },
                uniqueUsers: { $addToSet: "$user_id" },
                uniqueProfessionals: { $addToSet: "$professional_id" },
                totalAmountDeducted: { $sum: "$amount_deducted_from_user" },
              },
            },
            {
              $addFields: {
                uniqueUserCount: { $size: "$uniqueUsers" },
                uniqueProfessionalCount: { $size: "$uniqueProfessionals" },
                revenuePerCall: { $divide: ["$totalRevenue", "$callCount"] },
                hour12Format: {
                  $switch: {
                    branches: [
                      { case: { $eq: ["$_id", 0] }, then: "12:00 AM" },
                      { case: { $eq: ["$_id", 1] }, then: "1:00 AM" },
                      { case: { $eq: ["$_id", 2] }, then: "2:00 AM" },
                      { case: { $eq: ["$_id", 3] }, then: "3:00 AM" },
                      { case: { $eq: ["$_id", 4] }, then: "4:00 AM" },
                      { case: { $eq: ["$_id", 5] }, then: "5:00 AM" },
                      { case: { $eq: ["$_id", 6] }, then: "6:00 AM" },
                      { case: { $eq: ["$_id", 7] }, then: "7:00 AM" },
                      { case: { $eq: ["$_id", 8] }, then: "8:00 AM" },
                      { case: { $eq: ["$_id", 9] }, then: "9:00 AM" },
                      { case: { $eq: ["$_id", 10] }, then: "10:00 AM" },
                      { case: { $eq: ["$_id", 11] }, then: "11:00 AM" },
                      { case: { $eq: ["$_id", 12] }, then: "12:00 PM" },
                      { case: { $eq: ["$_id", 13] }, then: "1:00 PM" },
                      { case: { $eq: ["$_id", 14] }, then: "2:00 PM" },
                      { case: { $eq: ["$_id", 15] }, then: "3:00 PM" },
                      { case: { $eq: ["$_id", 16] }, then: "4:00 PM" },
                      { case: { $eq: ["$_id", 17] }, then: "5:00 PM" },
                      { case: { $eq: ["$_id", 18] }, then: "6:00 PM" },
                      { case: { $eq: ["$_id", 19] }, then: "7:00 PM" },
                      { case: { $eq: ["$_id", 20] }, then: "8:00 PM" },
                      { case: { $eq: ["$_id", 21] }, then: "9:00 PM" },
                      { case: { $eq: ["$_id", 22] }, then: "10:00 PM" },
                      { case: { $eq: ["$_id", 23] }, then: "11:00 PM" },
                    ],
                    default: "Unknown",
                  },
                },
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
                uniqueUsers: { $addToSet: "$user_id" },
                totalAmountDeducted: { $sum: "$amount_deducted_from_user" },
              },
            },
            {
              $addFields: {
                uniqueUserCount: { $size: "$uniqueUsers" },
                dayName: {
                  $switch: {
                    branches: [
                      { case: { $eq: ["$_id", 1] }, then: "Sunday" },
                      { case: { $eq: ["$_id", 2] }, then: "Monday" },
                      { case: { $eq: ["$_id", 3] }, then: "Tuesday" },
                      { case: { $eq: ["$_id", 4] }, then: "Wednesday" },
                      { case: { $eq: ["$_id", 5] }, then: "Thursday" },
                      { case: { $eq: ["$_id", 6] }, then: "Friday" },
                      { case: { $eq: ["$_id", 7] }, then: "Saturday" },
                    ],
                    default: "Unknown",
                  },
                },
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
                totalRevenue: { $sum: "$call_charged" },
              },
            },
            {
              $group: {
                _id: "$_id.hour",
                activeProfessionals: { $sum: 1 },
                totalCalls: { $sum: "$callCount" },
                totalHourlyRevenue: { $sum: "$totalRevenue" },
              },
            },
            {
              $addFields: {
                callsPerProfessional: {
                  $divide: ["$totalCalls", "$activeProfessionals"],
                },
                revenuePerProfessional: {
                  $divide: ["$totalHourlyRevenue", "$activeProfessionals"],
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
        recommendations: generateEnhancedPeakOptimizationRecommendations(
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
 * Enhanced user journey with pagination and detailed segments
 * Frontend: User behavior insights dashboard
 */
router.get("/insights/user-journey", async (req, res) => {
  try {
    const {
      user_segment = "all",
      timeframe = "30d",
      page = 1,
      limit = 20,
      sort_by = "totalSpent",
      sort_order = "desc",
    } = req.query;

    const dateFilter = getDateFilter(timeframe);
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    // First get the total count for pagination
    const totalUsersCount = await CallHistory.distinct("user_id", {
      call_recieved_at: dateFilter,
      call_status: "accepted",
      billing_status: "completed",
      ...appQuery,
    });

    const userJourneyAnalysis = await CallHistory.aggregate([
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
          callSequence: {
            $push: {
              date: "$call_recieved_at",
              professionalId: "$professional_id",
              professionalName: "$professional_name",
              duration: "$call_duration",
              amount: "$amount_deducted_from_user",
              callStatus: "$call_status",
              billingStatus: "$billing_status",
            },
          },
          totalCalls: { $sum: 1 },
          completedCalls: {
            $sum: {
              $cond: [{ $eq: ["$billing_status", "completed"] }, 1, 0],
            },
          },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalRevenue: { $sum: "$call_charged" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          lastActiveDate: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
          avgCallDuration: { $avg: "$call_duration" },
          totalCallDuration: { $sum: "$call_duration" },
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
          daysSinceLastActive: {
            $divide: [
              { $subtract: [new Date(), "$lastActiveDate"] },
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
                    $max: [
                      {
                        $divide: [
                          { $subtract: ["$lastCall", "$firstCall"] },
                          1000 * 60 * 60 * 24,
                        ],
                      },
                      1,
                    ],
                  },
                ],
              },
              "$totalCalls",
            ],
          },
          completionRate: {
            $multiply: [{ $divide: ["$completedCalls", "$totalCalls"] }, 100],
          },
        },
      },
      {
        $addFields: {
          userSegment: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 10000] },
                      { $gte: ["$totalCalls", 10] },
                    ],
                  },
                  then: "vip_customer",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 5000] },
                      { $gte: ["$completionRate", 80] },
                    ],
                  },
                  then: "premium_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 2000] },
                      { $gte: ["$totalCalls", 5] },
                    ],
                  },
                  then: "high_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 500] },
                      { $lte: ["$totalSpent", 1999] },
                    ],
                  },
                  then: "medium_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalCalls", 5] },
                      { $lt: ["$totalSpent", 2000] },
                    ],
                  },
                  then: "frequent_user",
                },
                {
                  case: {
                    $and: [
                      { $eq: ["$totalCalls", 1] },
                      { $gte: ["$daysSinceLastActive", 30] },
                    ],
                  },
                  then: "one_time_user",
                },
                {
                  case: {
                    $gte: ["$daysSinceLastActive", 60],
                  },
                  then: "inactive_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$daysSinceLastActive", 7] },
                      { $lt: ["$daysSinceLastActive", 60] },
                    ],
                  },
                  then: "at_risk_user",
                },
                {
                  case: {
                    $lte: ["$daysSinceLastActive", 7],
                  },
                  then: "active_user",
                },
              ],
              default: "low_value",
            },
          },
          engagementLevel: {
            $switch: {
              branches: [
                {
                  case: { $gte: ["$callFrequency", 1] },
                  then: "highly_engaged",
                },
                {
                  case: { $gte: ["$callFrequency", 0.5] },
                  then: "moderately_engaged",
                },
                {
                  case: { $gte: ["$callFrequency", 0.1] },
                  then: "low_engaged",
                },
              ],
              default: "very_low_engaged",
            },
          },
        },
      },
      {
        $match: user_segment !== "all" ? { userSegment: user_segment } : {},
      },
      {
        $sort: {
          [sort_by]: sort_order === "desc" ? -1 : 1,
        },
      },
      {
        $facet: {
          users: [{ $skip: skip }, { $limit: parseInt(limit) }],
          totalCount: [{ $count: "count" }],
        },
      },
    ]);

    // Calculate segment distribution
    const segmentDistribution = await CallHistory.aggregate([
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
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalCalls: { $sum: 1 },
          completedCalls: {
            $sum: {
              $cond: [{ $eq: ["$billing_status", "completed"] }, 1, 0],
            },
          },
          lastActiveDate: { $max: "$call_recieved_at" },
        },
      },
      {
        $addFields: {
          daysSinceLastActive: {
            $divide: [
              { $subtract: [new Date(), "$lastActiveDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
          completionRate: {
            $multiply: [{ $divide: ["$completedCalls", "$totalCalls"] }, 100],
          },
        },
      },
      {
        $addFields: {
          userSegment: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 10000] },
                      { $gte: ["$totalCalls", 10] },
                    ],
                  },
                  then: "vip_customer",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 5000] },
                      { $gte: ["$completionRate", 80] },
                    ],
                  },
                  then: "premium_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 2000] },
                      { $gte: ["$totalCalls", 5] },
                    ],
                  },
                  then: "high_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 500] },
                      { $lte: ["$totalSpent", 1999] },
                    ],
                  },
                  then: "medium_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalCalls", 5] },
                      { $lt: ["$totalSpent", 2000] },
                    ],
                  },
                  then: "frequent_user",
                },
                {
                  case: {
                    $and: [
                      { $eq: ["$totalCalls", 1] },
                      { $gte: ["$daysSinceLastActive", 30] },
                    ],
                  },
                  then: "one_time_user",
                },
                {
                  case: {
                    $gte: ["$daysSinceLastActive", 60],
                  },
                  then: "inactive_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$daysSinceLastActive", 7] },
                      { $lt: ["$daysSinceLastActive", 60] },
                    ],
                  },
                  then: "at_risk_user",
                },
                {
                  case: {
                    $lte: ["$daysSinceLastActive", 7],
                  },
                  then: "active_user",
                },
              ],
              default: "low_value",
            },
          },
        },
      },
      {
        $group: {
          _id: "$userSegment",
          count: { $sum: 1 },
          totalRevenue: { $sum: "$totalSpent" },
          avgSpent: { $avg: "$totalSpent" },
        },
      },
    ]);

    const totalCount = userJourneyAnalysis[0].totalCount[0]?.count || 0;
    const totalPages = Math.ceil(totalCount / parseInt(limit));

    res.json({
      success: true,
      data: {
        users: userJourneyAnalysis[0].users,
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalUsers: totalCount,
          hasNextPage: parseInt(page) < totalPages,
          hasPrevPage: parseInt(page) > 1,
          limit: parseInt(limit),
        },
        segmentDistribution,
        segmentDefinitions: getSegmentDefinitions(),
      },
      filters: {
        user_segment,
        timeframe,
        sort_by,
        sort_order,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/v1/analytics/insights/all-users
 * Get all users with advanced filtering and pagination
 */
router.get("/insights/all-users", async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      segment = "all",
      search = "",
      sort_by = "lastActiveDate",
      sort_order = "desc",
      min_spent = 0,
      max_spent = null,
      min_calls = 0,
      max_calls = null,
      activity_status = "all", // active, inactive, at_risk
    } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    // Build match conditions
    let matchConditions = {
      call_status: "accepted",
      billing_status: "completed",
      ...appQuery,
    };

    const pipeline = [
      { $match: matchConditions },
      {
        $group: {
          _id: "$user_id",
          userName: { $first: "$user_name" },
          totalCalls: { $sum: 1 },
          completedCalls: {
            $sum: {
              $cond: [{ $eq: ["$billing_status", "completed"] }, 1, 0],
            },
          },
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalRevenue: { $sum: "$call_charged" },
          firstCall: { $min: "$call_recieved_at" },
          lastCall: { $max: "$call_recieved_at" },
          lastActiveDate: { $max: "$call_recieved_at" },
          uniqueProfessionals: { $addToSet: "$professional_id" },
          avgCallDuration: { $avg: "$call_duration" },
          totalCallDuration: { $sum: "$call_duration" },
          callHistory: {
            $push: {
              date: "$call_recieved_at",
              professional: "$professional_name",
              duration: "$call_duration",
              amount: "$amount_deducted_from_user",
              status: "$billing_status",
            },
          },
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
          daysSinceLastActive: {
            $divide: [
              { $subtract: [new Date(), "$lastActiveDate"] },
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
                    $max: [
                      {
                        $divide: [
                          { $subtract: ["$lastCall", "$firstCall"] },
                          1000 * 60 * 60 * 24,
                        ],
                      },
                      1,
                    ],
                  },
                ],
              },
              "$totalCalls",
            ],
          },
          completionRate: {
            $multiply: [{ $divide: ["$completedCalls", "$totalCalls"] }, 100],
          },
        },
      },
      {
        $addFields: {
          userSegment: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 10000] },
                      { $gte: ["$totalCalls", 10] },
                    ],
                  },
                  then: "vip_customer",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 5000] },
                      { $gte: ["$completionRate", 80] },
                    ],
                  },
                  then: "premium_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 2000] },
                      { $gte: ["$totalCalls", 5] },
                    ],
                  },
                  then: "high_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 500] },
                      { $lte: ["$totalSpent", 1999] },
                    ],
                  },
                  then: "medium_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalCalls", 5] },
                      { $lt: ["$totalSpent", 2000] },
                    ],
                  },
                  then: "frequent_user",
                },
                {
                  case: {
                    $and: [
                      { $eq: ["$totalCalls", 1] },
                      { $gte: ["$daysSinceLastActive", 30] },
                    ],
                  },
                  then: "one_time_user",
                },
                {
                  case: {
                    $gte: ["$daysSinceLastActive", 60],
                  },
                  then: "inactive_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$daysSinceLastActive", 7] },
                      { $lt: ["$daysSinceLastActive", 60] },
                    ],
                  },
                  then: "at_risk_user",
                },
                {
                  case: {
                    $lte: ["$daysSinceLastActive", 7],
                  },
                  then: "active_user",
                },
              ],
              default: "low_value",
            },
          },
          activityStatus: {
            $switch: {
              branches: [
                { case: { $lte: ["$daysSinceLastActive", 7] }, then: "active" },
                {
                  case: { $lte: ["$daysSinceLastActive", 30] },
                  then: "recent",
                },
                {
                  case: { $lte: ["$daysSinceLastActive", 60] },
                  then: "at_risk",
                },
              ],
              default: "inactive",
            },
          },
        },
      },
    ];

    // Add filters
    const filterConditions = {};

    if (segment !== "all") {
      filterConditions.userSegment = segment;
    }

    if (search) {
      filterConditions.userName = { $regex: search, $options: "i" };
    }

    if (min_spent > 0) {
      filterConditions.totalSpent = { $gte: parseInt(min_spent) };
    }

    if (max_spent) {
      filterConditions.totalSpent = {
        ...filterConditions.totalSpent,
        $lte: parseInt(max_spent),
      };
    }

    if (min_calls > 0) {
      filterConditions.totalCalls = { $gte: parseInt(min_calls) };
    }

    if (max_calls) {
      filterConditions.totalCalls = {
        ...filterConditions.totalCalls,
        $lte: parseInt(max_calls),
      };
    }

    if (activity_status !== "all") {
      filterConditions.activityStatus = activity_status;
    }

    if (Object.keys(filterConditions).length > 0) {
      pipeline.push({ $match: filterConditions });
    }

    // Add pagination
    pipeline.push({
      $facet: {
        users: [
          {
            $sort: {
              [sort_by]: sort_order === "desc" ? -1 : 1,
            },
          },
          { $skip: skip },
          { $limit: parseInt(limit) },
        ],
        totalCount: [{ $count: "count" }],
      },
    });

    const result = await CallHistory.aggregate(pipeline);
    const users = result[0].users;
    const totalCount = result[0].totalCount[0]?.count || 0;
    const totalPages = Math.ceil(totalCount / parseInt(limit));

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalUsers: totalCount,
          hasNextPage: parseInt(page) < totalPages,
          hasPrevPage: parseInt(page) > 1,
          limit: parseInt(limit),
        },
        segmentDefinitions: getSegmentDefinitions(),
      },
      filters: {
        segment,
        search,
        sort_by,
        sort_order,
        min_spent,
        max_spent,
        min_calls,
        max_calls,
        activity_status,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Helper function to generate enhanced recommendations
function generateEnhancedPeakOptimizationRecommendations(data) {
  const recommendations = [];

  // Find peak hours
  const peakHour = data.hourlyPatterns.reduce((max, current) =>
    current.callCount > max.callCount ? current : max
  );

  const peakRevenue = data.hourlyPatterns.reduce((max, current) =>
    current.totalRevenue > max.totalRevenue ? current : max
  );

  recommendations.push({
    type: "peak_hour",
    message: `Peak call volume is at ${peakHour.hour12Format} with ${peakHour.callCount} calls. Ensure maximum professional availability.`,
    priority: "high",
    impact: "revenue_optimization",
  });

  recommendations.push({
    type: "peak_revenue",
    message: `Highest revenue generated at ${peakRevenue.hour12Format} (INR ${peakRevenue.totalRevenue}). Focus marketing efforts here.`,
    priority: "high",
    impact: "revenue_optimization",
  });

  // Find low activity periods
  const avgCallCount =
    data.hourlyPatterns.reduce((sum, h) => sum + h.callCount, 0) /
    data.hourlyPatterns.length;
  const lowActivityHours = data.hourlyPatterns.filter(
    (h) => h.callCount < avgCallCount * 0.5
  );

  if (lowActivityHours.length > 0) {
    recommendations.push({
      type: "low_activity",
      message: `Low activity during ${lowActivityHours
        .map((h) => h.hour12Format)
        .join(
          ", "
        )}. Consider promotional campaigns or professional incentives.`,
      priority: "medium",
      impact: "growth_opportunity",
    });
  }

  // Professional availability insights
  const underUtilizedHours = data.professionalAvailability.filter(
    (h) => h.callsPerProfessional < 2
  );

  if (underUtilizedHours.length > 0) {
    recommendations.push({
      type: "professional_optimization",
      message: `Professionals underutilized during ${underUtilizedHours.length} hours. Consider redistributing schedules.`,
      priority: "medium",
      impact: "efficiency_optimization",
    });
  }

  // Weekend vs weekday analysis
  const weekendDays = data.weeklyPatterns.filter(
    (d) => d._id === 1 || d._id === 7
  ); // Sunday and Saturday
  const weekdayDays = data.weeklyPatterns.filter(
    (d) => d._id >= 2 && d._id <= 6
  );

  const avgWeekendCalls =
    weekendDays.reduce((sum, d) => sum + d.callCount, 0) / weekendDays.length;
  const avgWeekdayCalls =
    weekdayDays.reduce((sum, d) => sum + d.callCount, 0) / weekdayDays.length;

  if (avgWeekendCalls > avgWeekdayCalls * 1.2) {
    recommendations.push({
      type: "weekend_opportunity",
      message: `Weekend activity is ${(
        (avgWeekendCalls / avgWeekdayCalls - 1) *
        100
      ).toFixed(1)}% higher. Consider weekend-specific campaigns.`,
      priority: "medium",
      impact: "revenue_optimization",
    });
  }

  return recommendations;
}

// Helper function to get segment definitions
function getSegmentDefinitions() {
  return {
    vip_customer: {
      name: "VIP Customer",
      description: "Users who have spent ≥ INR 10,000 and made ≥ 10 calls",
      criteria: "High spending + High frequency",
      color: "#8B5CF6",
      priority: "highest",
    },
    premium_user: {
      name: "Premium User",
      description:
        "Users who have spent ≥ INR 5,000 with ≥ 80% completion rate",
      criteria: "High spending + High completion rate",
      color: "#10B981",
      priority: "high",
    },
    high_value: {
      name: "High Value",
      description: "Users who have spent ≥ INR 2,000 and made ≥ 5 calls",
      criteria: "Good spending + Regular usage",
      color: "#3B82F6",
      priority: "high",
    },
    medium_value: {
      name: "Medium Value",
      description: "Users who have spent INR 500-1,999",
      criteria: "Moderate spending",
      color: "#F59E0B",
      priority: "medium",
    },
    frequent_user: {
      name: "Frequent User",
      description: "Users with ≥ 5 calls but < INR 2,000 spent",
      criteria: "High frequency + Low spending",
      color: "#EF4444",
      priority: "medium",
    },
    active_user: {
      name: "Active User",
      description: "Users active within last 7 days",
      criteria: "Recent activity",
      color: "#06B6D4",
      priority: "medium",
    },
    at_risk_user: {
      name: "At Risk User",
      description: "Users inactive for 7-60 days",
      criteria: "Declining engagement",
      color: "#F97316",
      priority: "high",
    },
    inactive_user: {
      name: "Inactive User",
      description: "Users inactive for > 60 days",
      criteria: "No recent activity",
      color: "#6B7280",
      priority: "low",
    },
    one_time_user: {
      name: "One-time User",
      description: "Users with only 1 call and inactive > 30 days",
      criteria: "Single interaction",
      color: "#DC2626",
      priority: "low",
    },
    low_value: {
      name: "Low Value",
      description: "Users with minimal spending and activity",
      criteria: "Low engagement overall",
      color: "#9CA3AF",
      priority: "low",
    },
  };
}

/**
 * GET /api/v1/analytics/insights/user-segments-overview
 * Get overview of all user segments
 */
router.get("/insights/user-segments-overview", async (req, res) => {
  try {
    const { timeframe = "30d" } = req.query;
    const dateFilter = getDateFilter(timeframe);
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const segmentOverview = await CallHistory.aggregate([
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
          totalSpent: { $sum: "$amount_deducted_from_user" },
          totalCalls: { $sum: 1 },
          completedCalls: {
            $sum: {
              $cond: [{ $eq: ["$billing_status", "completed"] }, 1, 0],
            },
          },
          lastActiveDate: { $max: "$call_recieved_at" },
        },
      },
      {
        $addFields: {
          daysSinceLastActive: {
            $divide: [
              { $subtract: [new Date(), "$lastActiveDate"] },
              1000 * 60 * 60 * 24,
            ],
          },
          completionRate: {
            $multiply: [{ $divide: ["$completedCalls", "$totalCalls"] }, 100],
          },
        },
      },
      {
        $addFields: {
          userSegment: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 10000] },
                      { $gte: ["$totalCalls", 10] },
                    ],
                  },
                  then: "vip_customer",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 5000] },
                      { $gte: ["$completionRate", 80] },
                    ],
                  },
                  then: "premium_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 2000] },
                      { $gte: ["$totalCalls", 5] },
                    ],
                  },
                  then: "high_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalSpent", 500] },
                      { $lte: ["$totalSpent", 1999] },
                    ],
                  },
                  then: "medium_value",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$totalCalls", 5] },
                      { $lt: ["$totalSpent", 2000] },
                    ],
                  },
                  then: "frequent_user",
                },
                {
                  case: {
                    $and: [
                      { $eq: ["$totalCalls", 1] },
                      { $gte: ["$daysSinceLastActive", 30] },
                    ],
                  },
                  then: "one_time_user",
                },
                {
                  case: {
                    $gte: ["$daysSinceLastActive", 60],
                  },
                  then: "inactive_user",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$daysSinceLastActive", 7] },
                      { $lt: ["$daysSinceLastActive", 60] },
                    ],
                  },
                  then: "at_risk_user",
                },
                {
                  case: {
                    $lte: ["$daysSinceLastActive", 7],
                  },
                  then: "active_user",
                },
              ],
              default: "low_value",
            },
          },
        },
      },
      {
        $group: {
          _id: "$userSegment",
          userCount: { $sum: 1 },
          totalRevenue: { $sum: "$totalSpent" },
          avgSpentPerUser: { $avg: "$totalSpent" },
          avgCallsPerUser: { $avg: "$totalCalls" },
          totalCalls: { $sum: "$totalCalls" },
        },
      },
      {
        $sort: { totalRevenue: -1 },
      },
    ]);

    res.json({
      success: true,
      data: {
        segments: segmentOverview,
        segmentDefinitions: getSegmentDefinitions(),
      },
      timeframe,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
