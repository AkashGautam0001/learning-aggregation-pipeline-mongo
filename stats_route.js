const express = require("express");
const { Payment } = require("../models/payment_model");
const { CallHistory } = require("../models/call_history_model");
const { User } = require("../models/user_model");
const { Professional } = require("../models/professional_model");
const { getAppQuery } = require("../utils/helper");

const router = express.Router();

// Get total amount from all payments
router.get("/get_all_amount", async (req, res) => {
  try {
    const totalAmount = await Payment.aggregate([
      { $group: { _id: null, totalAmount: { $sum: "$amount" } } },
    ]);

    return res.status(200).json({
      status: true,
      message: "Total amount fetched successfully",
      totalAmount: totalAmount.length > 0 ? totalAmount[0].totalAmount : 0,
    });
  } catch (error) {
    console.error("Error fetching total amount:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching total amount",
      error: error.message,
    });
  }
});

// Get total call duration
router.get("/get_total_call_duration", async (req, res) => {
  try {
    const totalDuration = await CallHistory.aggregate([
      { $group: { _id: null, totalCallDuration: { $sum: "$call_duration" } } },
    ]);

    return res.status(200).json({
      status: true,
      message: "Total call duration fetched successfully",
      totalCallDuration:
        totalDuration.length > 0 ? totalDuration[0].totalCallDuration : 0,
    });
  } catch (error) {
    console.error("Error fetching total call duration:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching total call duration",
      error: error.message,
    });
  }
});

// Get total call count
router.get("/total_call_received_count", async (req, res) => {
  try {
    const totalCount = await CallHistory.countDocuments();

    return res.status(200).json({
      status: true,
      message: "Total call count fetched successfully",
      totalCallCount: totalCount,
    });
  } catch (error) {
    console.error("Error fetching total call count:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching total call count",
      error: error.message,
    });
  }
});

// Get recent users and total count
router.get("/getRecentUsersAndTotalCount", async (req, res) => {
  try {
    const number = parseInt(req.query.number) || 10;

    const [recentUsers, totalUsersCount, recentlyJoinedCount] =
      await Promise.all([
        User.find({ role: "user" })
          .sort({ created_at: -1 })
          .limit(number)
          .select("name email phone created_at"),

        User.countDocuments({ role: "user" }),

        User.countDocuments({
          role: "user",
          created_at: {
            $gte: new Date(new Date().setDate(new Date().getDate() - 30)),
          },
        }),
      ]);

    return res.status(200).json({
      status: true,
      message: "Recent users and counts fetched successfully",
      recentlyJoinedUsers: recentUsers,
      totalUsersCount,
      totalRecentlyJoinedUsers: recentlyJoinedCount,
    });
  } catch (error) {
    console.error("Error fetching recent users:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching recent users",
      error: error.message,
    });
  }
});

// Get recent professionals and total count
router.get("/getRecentProfessionalsAndTotalCount", async (req, res) => {
  try {
    const number = parseInt(req.query.number) || 10;

    const [recentProfessionals, totalCount, recentlyJoinedCount] =
      await Promise.all([
        User.find({ role: "professional" })
          .sort({ created_at: -1 })
          .limit(number)
          .select("name email phone specialization created_at"),

        User.countDocuments({ role: "professional" }),

        User.countDocuments({
          role: "professional",
          created_at: {
            $gte: new Date(new Date().setDate(new Date().getDate() - 30)),
          },
        }),
      ]);

    return res.status(200).json({
      status: true,
      message: "Recent professionals and counts fetched successfully",
      recentProfessionals,
      totalCount,
      totalRecentlyJoinedProfessional: recentlyJoinedCount,
    });
  } catch (error) {
    console.error("Error fetching recent professionals:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching recent professionals",
      error: error.message,
    });
  }
});

// Daily recharges for the past 30 days (did date correction)
// router.get("/last-30-days-recharges", async (req, res) => {
//   try {
//     const now = new Date();

//     // Truncate `today` to start of the next day (00:00:00 of tomorrow)
//     const today = new Date(
//       Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
//     );

//     // Truncate to 30 days ago, start of the day
//     const thirtyDaysAgo = new Date(
//       Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29)
//     );

//     const appName = req.headers["x-app-name"] ?? "feelzy";
//     const isFeelzy = appName === "feelzy";

//     const query = isFeelzy
//       ? {
//           $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
//         }
//       : {
//           app_name: appName,
//         };

//     const data = await Payment.aggregate([
//       {
//         $match: {
//           created_at: {
//             $gte: thirtyDaysAgo,
//             $lt: today, // strictly less than tomorrow start
//           },
//           ...query,
//         },
//       },
//       {
//         $group: {
//           _id: {
//             $dateToString: {
//               format: "%Y-%m-%d",
//               date: "$created_at",
//             },
//           },
//           totalAmount: { $sum: "$amount" },
//           count: { $sum: 1 },
//         },
//       },
//       {
//         $sort: { _id: 1 },
//       },
//     ]);

//     const formattedData = data.map((item) => ({
//       name: item._id, // "YYYY-MM-DD"
//       recharge: item.totalAmount,
//       count: item.count,
//     }));

//     return res.status(200).json({
//       status: true,
//       message: "Daily recharges for the past 30 days fetched successfully",
//       data: formattedData,
//     });
//   } catch (error) {
//     console.error("Error fetching daily recharges:", error);
//     return res.status(500).json({
//       status: false,
//       message: "Server error while fetching daily recharges",
//       error: error.message,
//     });
//   }
// });

router.get("/last-30-days-recharges", async (req, res) => {
  try {
    const now = new Date();

    // For IST, "today" starts at 18:30:00 UTC of the previous day
    const endOfTodayIST_UTC = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        18,
        29,
        59,
        999
      )
    );

    const startOf30DaysAgoIST_UTC = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - 29 - 1, // subtract 1 extra for IST shift
        18,
        30,
        0,
        0
      )
    );

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const isFeelzy = appName === "feelzy";

    const matchConditions = [
      {
        created_at: {
          $gte: startOf30DaysAgoIST_UTC,
          $lte: endOfTodayIST_UTC,
        },
      },
    ];

    // Add app filter
    if (isFeelzy) {
      matchConditions.push({
        $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
      });
    } else {
      matchConditions.push({ app_name: appName });
    }

    // Add payment status filter
    matchConditions.push({
      $or: [{ payment_status: { $exists: false } }, { payment_status: "paid" }],
    });

    const data = await Payment.aggregate([
      {
        $match: { $and: matchConditions },
      },
      {
        $addFields: {
          ist_date: {
            $dateToString: {
              date: { $add: ["$created_at", 5.5 * 60 * 60 * 1000] }, // Shift to IST
              format: "%Y-%m-%d",
            },
          },
        },
      },
      {
        $group: {
          _id: "$ist_date",
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { _id: 1 },
      },
    ]);

    const formattedData = data.map((item) => ({
      name: item._id,
      recharge: item.totalAmount,
      count: item.count,
    }));

    return res.status(200).json({
      status: true,
      message: "Daily recharges for the past 30 days fetched successfully",
      data: formattedData,
    });
  } catch (error) {
    console.error("Error fetching daily recharges:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching daily recharges",
      error: error.message,
    });
  }
});

// Monthly recharges for the past 12 months (for graph) - working
router.get("/monthly-recharges", async (req, res) => {
  try {
    const now = new Date();

    // Step 1: Truncate current time to end of this month (for safety)
    const endOfThisMonthUTC = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth() + 1, // move to next month
        0,
        23,
        59,
        59,
        999
      )
    );
    // endOfThisMonthUTC.setUTCDate(0); // set to last day of this month

    // Step 2: Get 12 months ago, start of that month
    const twelveMonthsAgo = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1, 0, 0, 0, 0)
    );

    console.log("twelveMonthsAgo:", twelveMonthsAgo);
    console.log("endOfThisMonthUTC:", endOfThisMonthUTC);

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const isFeelzy = appName === "feelzy";

    const matchConditions = [
      {
        created_at: {
          $gte: twelveMonthsAgo,
          $lte: endOfThisMonthUTC,
        },
      },
    ];

    if (isFeelzy) {
      matchConditions.push({
        $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
      });
    } else {
      matchConditions.push({ app_name: appName });
    }

    // Add payment status filter
    matchConditions.push({
      $or: [{ payment_status: { $exists: false } }, { payment_status: "paid" }],
    });

    const data = await Payment.aggregate([
      {
        $match: { $and: matchConditions },
      },
      {
        $group: {
          _id: {
            year: { $year: "$created_at" },
            month: { $month: "$created_at" },
          },
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { "_id.year": 1, "_id.month": 1 },
      },
    ]);

    // Format output for charts
    const formattedData = data.map((item) => {
      const monthNames = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];
      const monthName = monthNames[item._id.month - 1];
      return {
        name: `${monthName} ${item._id.year}`,
        recharge: item.totalAmount,
        count: item.count,
      };
    });

    return res.status(200).json({
      status: true,
      message: "Monthly recharges for the past 12 months fetched successfully",
      data: formattedData,
    });
  } catch (error) {
    console.error("Error fetching monthly recharges:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching monthly recharges",
      error: error.message,
    });
  }
});

// Monthly calling statistics for the past 12 months -- not working
router.get("/monthly-calls", async (req, res) => {
  try {
    const now = new Date();
    const twelveMonthsAgo = new Date(now);
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
    twelveMonthsAgo.setDate(1);
    twelveMonthsAgo.setHours(0, 0, 0, 0);

    const data = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: {
            $gte: twelveMonthsAgo,
            $lte: now,
          },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$call_recieved_at" },
            month: { $month: "$call_recieved_at" },
          },
          totalCalls: { $sum: 1 },
          totalDuration: { $sum: "$call_duration" },
        },
      },
      {
        $sort: { "_id.year": 1, "_id.month": 1 },
      },
    ]);

    console.log("Raw aggregation result:", data);

    const formattedData = data.map((item) => {
      const monthNames = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];
      const monthName = monthNames[item._id.month - 1];
      return {
        name: `${monthName} ${item._id.year}`,
        totalCalls: item.totalCalls,
        totalDuration: Math.round(item.totalDuration / 60),
      };
    });

    console.log("Formatted data:", formattedData);

    return res.status(200).json({
      status: true,
      message: "Monthly call statistics fetched successfully",
      data: formattedData,
    });
  } catch (error) {
    console.error("Error fetching monthly call statistics:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching monthly call statistics",
      error: error.message,
    });
  }
});

// Monthly new users and professionals joined - working
router.get("/monthly-new-users", async (req, res) => {
  try {
    const now = new Date();

    const startOfRange = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1, 0, 0, 0, 0)
    );

    const endOfRange = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth() + 1, // first day of next month
        1,
        0,
        0,
        0,
        0
      )
    );

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const isFeelzy = appName === "feelzy";

    const appQuery = isFeelzy
      ? {
          $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
        }
      : { app_name: appName };

    // User stats
    const userData = await User.aggregate([
      {
        $match: {
          created_at: { $gte: startOfRange, $lt: endOfRange },
          ...appQuery,
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$created_at" },
            month: { $month: "$created_at" },
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { "_id.year": 1, "_id.month": 1 },
      },
    ]);

    // Professional stats
    const professionalData = await Professional.aggregate([
      {
        $match: {
          created_at: { $gte: startOfRange, $lt: endOfRange },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$created_at" },
            month: { $month: "$created_at" },
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { "_id.year": 1, "_id.month": 1 },
      },
    ]);

    // Month map
    const monthsMap = {};

    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];

    const formatKey = (year, month) => `${monthNames[month - 1]} ${year}`;

    userData.forEach(({ _id, count }) => {
      const key = formatKey(_id.year, _id.month);
      monthsMap[key] ??= { name: key, users: 0, professionals: 0 };
      monthsMap[key].users = count;
    });

    professionalData.forEach(({ _id, count }) => {
      const key = formatKey(_id.year, _id.month);
      monthsMap[key] ??= { name: key, users: 0, professionals: 0 };
      monthsMap[key].professionals = count;
    });

    // Fill missing months (ensure 12 months appear)
    for (let i = 0; i < 12; i++) {
      const d = new Date(startOfRange);
      d.setUTCMonth(d.getUTCMonth() + i);
      const key = `${monthNames[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
      monthsMap[key] ??= { name: key, users: 0, professionals: 0 };
    }

    const formattedData = Object.values(monthsMap).sort((a, b) => {
      const [aMonth, aYear] = a.name.split(" ");
      const [bMonth, bYear] = b.name.split(" ");
      if (aYear !== bYear) return aYear - bYear;
      return monthNames.indexOf(aMonth) - monthNames.indexOf(bMonth);
    });

    return res.status(200).json({
      status: true,
      message: "Monthly new users statistics fetched successfully",
      data: formattedData,
    });
  } catch (error) {
    console.error("Error fetching monthly new users statistics:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching monthly new users statistics",
      error: error.message,
    });
  }
});

router.get("/daily-total-recharges", async (req, res) => {
  try {
    const { startUTC, endUTC } = getTodayISTCustomRange();
    const appName = req.headers["x-app-name"] ?? "feelzy";
    const isFeelzy = appName === "feelzy";

    const matchConditions = [
      {
        created_at: {
          $gte: startUTC,
          $lte: endUTC,
        },
      },
    ];

    if (isFeelzy) {
      matchConditions.push({
        $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
      });
    } else {
      matchConditions.push({ app_name: appName });
    }

    // Add payment status filter
    matchConditions.push({
      $or: [{ payment_status: { $exists: false } }, { payment_status: "paid" }],
    });

    const data = await Payment.aggregate([
      {
        $match: {
          $and: matchConditions,
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$created_at",
              timezone: "Asia/Kolkata", // 🛠️ Group by IST date
            },
          },
          totalAmount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    console.log("Daily recharges data:", data);

    return res.status(200).json({
      status: true,
      message: data.length
        ? "Today's total recharges (IST) fetched successfully"
        : "No data found for today's recharges (IST)",
      data,
    });
  } catch (error) {
    console.error("Error fetching daily recharges:", error);
    return res.status(500).json({
      status: false,
      message: "Server error while fetching daily recharges",
      error: error.message,
    });
  }
});

router.get("/analytics/hourly-pattern", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";

    const isFeelzy = appName === "feelzy";

    const query = isFeelzy
      ? {
          $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
        }
      : { app_name: appName };

    const pipeline = [
      {
        $match: {
          ...query,
        },
      },
      {
        $project: {
          hour: { $hour: "$created_at" },
          amount: 1,
          created_at: 1,
        },
      },
      {
        $group: {
          _id: "$hour",
          total_amount: { $sum: "$amount" },
          transaction_count: { $sum: 1 },
          avg_amount: { $avg: "$amount" },
        },
      },
      {
        $sort: { _id: 1 },
      },
    ];

    const result = await Payment.aggregate(pipeline);

    return res.status(200).json({
      success: true,
      data: result.map((item) => ({
        hour: item._id,
        total_amount: item.total_amount,
        transaction_count: item.transaction_count,
        average_amount: Math.round(item.avg_amount * 100) / 100,
      })),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. API to get peak recharge times (most active hours)
router.get("/analytics/peak-times", async (req, res) => {
  try {
    const appName = req.headers["x-app-name"] ?? "feelzy";

    const isFeelzy = appName === "feelzy";

    const query = isFeelzy
      ? {
          $or: [{ app_name: "feelzy" }, { app_name: { $exists: false } }],
        }
      : { app_name: appName };

    const pipeline = [
      {
        $match: {
          ...query,
        },
      },
      {
        $project: {
          hour: { $hour: "$created_at" },
          amount: 1,
        },
      },
      {
        $group: {
          _id: "$hour",
          total_transactions: { $sum: 1 },
          total_amount: { $sum: "$amount" },
        },
      },
      {
        $sort: { total_transactions: -1 },
      },
      {
        $limit: 5,
      },
    ];

    const result = await Payment.aggregate(pipeline);

    return res.json({
      success: true,
      peak_hours: result.map((item) => ({
        hour: item._id,
        hour_display: `${item._id}:00 - ${item._id + 1}:00`,
        transaction_count: item.total_transactions,
        total_amount: item.total_amount,
      })),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function getTodayISTCustomRange() {
  const now = new Date();

  // IST offset in minutes (UTC+5:30)
  const IST_OFFSET = 330;

  // Get current date in IST
  const istNow = new Date(now.getTime() + IST_OFFSET * 60 * 1000);

  // Get the IST year, month, and date
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const date = istNow.getUTCDate();

  // Create start and end times in IST
  const startIST = new Date(Date.UTC(year, month, date, 0, 0, 0));
  const endIST = new Date(Date.UTC(year, month, date, 23, 59, 59, 999));

  // Convert IST time to UTC by subtracting the offset
  const startUTC = new Date(startIST.getTime() - IST_OFFSET * 60 * 1000);
  const endUTC = new Date(endIST.getTime() - IST_OFFSET * 60 * 1000);

  return { startUTC, endUTC };
}

function getUTCFromISTDate(istDateStr) {
  const [yyyy, mm, dd] = istDateStr.split("-").map(Number);

  const startIST = new Date(Date.UTC(yyyy, mm - 1, dd, 0, 0, 0));
  const endIST = new Date(Date.UTC(yyyy, mm - 1, dd, 23, 59, 59, 999));

  const startUTC = new Date(startIST.getTime() - 5.5 * 60 * 60 * 1000);
  const endUTC = new Date(endIST.getTime() - 5.5 * 60 * 60 * 1000);

  return { startUTC, endUTC };
}

router.get("/analytics/recharge-count-old-new", async (req, res) => {
  try {
    const { fromDate: from, toDate: to } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: fromDate and toDate",
      });
    }

    const { startUTC: fromDate } = getUTCFromISTDate(from);
    const { endUTC: toDate } = getUTCFromISTDate(to);

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    // 1. Get all distinct users who recharged in the range with valid payment_status
    const rechargedUserIds = await Payment.distinct("user_id", {
      $and: [
        appQuery,
        { created_at: { $gte: fromDate, $lte: toDate } },
        {
          $or: [
            { payment_status: { $exists: false } },
            { payment_status: "paid" },
          ],
        },
      ],
    });

    // 2. Count new users in the range
    const newUserCount = await User.countDocuments({
      $and: [appQuery, { created_at: { $gte: fromDate, $lte: toDate } }],
    });

    // 3. Count new users who recharged
    const newUserRechargeCount = await User.countDocuments({
      $and: [
        { user_id: { $in: rechargedUserIds } },
        { created_at: { $gte: fromDate, $lte: toDate } },
        appQuery,
      ],
    });

    // 4. Count old users who recharged
    const oldUserRechargeCount = await User.countDocuments({
      $and: [
        { user_id: { $in: rechargedUserIds } },
        { created_at: { $lt: fromDate } },
        appQuery,
      ],
    });

    const newUserRechargePercent =
      newUserCount > 0
        ? ((newUserRechargeCount / newUserCount) * 100).toFixed(2)
        : "0.00";

    return res.status(200).json({
      success: true,
      data: {
        newUserCount,
        newUserRechargeCount,
        oldUserRechargeCount,
        newUserRechargePercent,
      },
      message: "Data fetched successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/analytics/recharges/new-users", async (req, res) => {
  try {
    const { fromDate: from, toDate: to, page = 1, limit = 10 } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: fromDate and toDate",
      });
    }
    const { startUTC: fromDate } = getUTCFromISTDate(from);
    const { endUTC: toDate } = getUTCFromISTDate(to);

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const rechargedUserIds = await Payment.distinct("user_id", {
      $and: [
        appQuery,
        { created_at: { $gte: fromDate, $lte: toDate } },
        {
          $or: [
            { payment_status: { $exists: false } },
            { payment_status: "paid" },
          ],
        },
      ],
    });

    const total = await User.countDocuments({
      user_id: { $in: rechargedUserIds },
      created_at: { $gte: fromDate, $lte: toDate },
      ...appQuery,
    });

    const users = await User.find({
      user_id: { $in: rechargedUserIds },
      created_at: { $gte: fromDate, $lte: toDate },
      ...appQuery,
    })
      .select("user_id fullname phone wallet_balance")
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    console.log("new-users-recharges", {
      total,
      users,
    });

    return res.status(200).json({
      success: true,
      data: users,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
      message: "New users who recharged fetched successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/analytics/recharges/old-users", async (req, res) => {
  try {
    const { fromDate: from, toDate: to, page = 1, limit = 10 } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: fromDate and toDate",
      });
    }

    const { startUTC: fromDate } = getUTCFromISTDate(from);
    const { endUTC: toDate } = getUTCFromISTDate(to);

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const rechargedUserIds = await Payment.distinct("user_id", {
      $and: [
        appQuery,
        { created_at: { $gte: fromDate, $lte: toDate } },
        {
          $or: [
            { payment_status: { $exists: false } },
            { payment_status: "paid" },
          ],
        },
      ],
    });

    const total = await User.countDocuments({
      user_id: { $in: rechargedUserIds },
      created_at: { $lt: fromDate },
      ...appQuery,
    });

    const users = await User.find({
      user_id: { $in: rechargedUserIds },
      created_at: { $lt: fromDate },
      ...appQuery,
    })
      .select("user_id fullname phone wallet_balance")
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    console.log("old-users-recharges", {
      total,
      users,
    });

    return res.status(200).json({
      success: true,
      data: users,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
      message: "Old users who recharged fetched successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// Helper function to get date range
const getDateRange = (filter) => {
  const now = new Date();
  const IST_OFFSET = 330; // 5 hours 30 minutes in minutes

  // Shift current time to IST
  const istNow = new Date(now.getTime() + IST_OFFSET * 60 * 1000);

  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const date = istNow.getUTCDate();

  let startUTC, endUTC;

  if (filter === "today") {
    // Start of today IST
    startUTC = new Date(
      Date.UTC(year, month, date, 0, 0, 0) - IST_OFFSET * 60 * 1000
    );
    // End of today IST
    endUTC = new Date(
      Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET * 60 * 1000
    );
  } else if (filter === "last7days") {
    // Start 7 days ago at 00:00 IST
    const startDateIST = new Date(
      Date.UTC(year, month, date, 0, 0, 0) - IST_OFFSET * 60 * 1000
    );
    startUTC = new Date(startDateIST.getTime() - 7 * 24 * 60 * 60 * 1000); // minus 7 days
    // End today at 23:59:59 IST
    endUTC = new Date(
      Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET * 60 * 1000
    );
  } else {
    // Default fallback: today
    startUTC = new Date(
      Date.UTC(year, month, date, 0, 0, 0) - IST_OFFSET * 60 * 1000
    );
    endUTC = new Date(
      Date.UTC(year, month, date, 23, 59, 59, 999) - IST_OFFSET * 60 * 1000
    );
  }

  console.log("startDate: at call stat", startUTC);
  console.log("endDate: at call stat", endUTC);

  return { startDate: startUTC, endDate: endUTC };
};

// ====================================
// PAYMENT LIVE DATA API
// ====================================
router.get("/payments/live", async (req, res) => {
  try {
    const {
      filter = "today", // 'today' or 'last7days'
      page = 1,
      limit = 50,
      search = "", // Search by user name or phone
    } = req.query;

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const { startDate, endDate } = getDateRange(filter);

    console.log("startDate:", startDate);
    console.log("endDate:", endDate);
    // Build aggregation pipeline
    const pipeline = [
      // Match payments in date range
      {
        $match: {
          created_at: {
            $gte: startDate,
            $lte: endDate,
          },
          ...appQuery,
        },
      },
      // Lookup user details
      {
        $lookup: {
          from: "users",
          localField: "user_id",
          foreignField: "user_id",
          as: "user_details",
        },
      },
      {
        $unwind: {
          path: "$user_details",
          preserveNullAndEmptyArrays: true,
        },
      },
      // Add computed fields
      {
        $addFields: {
          user_name: "$user_details.fullname",
          user_phone: "$user_details.phone",
          formatted_amount: {
            $concat: [
              { $toString: "$amount" },
              " ",
              { $ifNull: ["$currency", "INR"] },
            ],
          },
        },
      },
    ];

    // Add search filter if provided
    if (search && search.trim()) {
      pipeline.push({
        $match: {
          $or: [
            { user_name: { $regex: search.trim(), $options: "i" } },
            { user_phone: { $regex: search.trim(), $options: "i" } },
          ],
        },
      });
    }

    // Add sorting
    pipeline.push({
      $sort: { created_at: -1 },
    });

    // Project final fields
    pipeline.push({
      $project: {
        _id: 1,
        razorpay_payment_id: 1,
        user_name: { $ifNull: ["$user_name", "Unknown User"] },
        user_phone: { $ifNull: ["$user_phone", "N/A"] },
        amount: 1,
        formatted_amount: 1,
        currency: 1,
        payment_status: 1,
        payment_method: 1,
        created_at: 1,
        updated_at: 1,
        platform: 1,
        source_type: 1,
      },
    });

    // Execute aggregation with pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const payments = await Payment.aggregate([
      ...pipeline,
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    // Get total count
    const countPipeline = [
      ...pipeline.slice(0, -1), // Remove projection
      { $count: "total" },
    ];
    const countResult = await Payment.aggregate(countPipeline);
    const total = countResult.length > 0 ? countResult[0].total : 0;

    // Get summary statistics
    const summaryPipeline = [
      ...pipeline.slice(0, -2), // Remove sort and projection
      {
        $group: {
          _id: null,
          total_amount: { $sum: "$amount" },
          total_successfull_amount: {
            $sum: {
              $cond: [{ $eq: ["$payment_status", "paid"] }, "$amount", 0],
            },
          },
          successful_payments: {
            $sum: { $cond: [{ $eq: ["$payment_status", "paid"] }, 1, 0] },
          },
          failed_payments: {
            $sum: { $cond: [{ $eq: ["$payment_status", "failed"] }, 1, 0] },
          },
          pending_payments: {
            $sum: {
              $cond: [
                { $in: ["$payment_status", ["created", "initiated"]] },
                1,
                0,
              ],
            },
          },
        },
      },
    ];

    const summaryResult = await Payment.aggregate(summaryPipeline);
    const summary =
      summaryResult.length > 0
        ? summaryResult[0]
        : {
            total_amount: 0,
            total_successfull_amount: 0,
            successful_payments: 0,
            failed_payments: 0,
            pending_payments: 0,
          };

    res.status(200).json({
      success: true,
      data: {
        payments,
        pagination: {
          current_page: parseInt(page),
          per_page: parseInt(limit),
          total_records: total,
          total_pages: Math.ceil(total / parseInt(limit)),
        },
        summary: {
          total_amount: summary.total_amount,
          total_successfull_amount: summary.total_successfull_amount,
          successful_payments: summary.successful_payments,
          failed_payments: summary.failed_payments,
          pending_payments: summary.pending_payments,
          filter_applied: filter,
          date_range: { startDate, endDate },
        },
      },
    });
  } catch (error) {
    console.error("Payment live data error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
});

// ====================================
// CALL HISTORY LIVE DATA API
// ====================================
router.get("/callhistory/live", async (req, res) => {
  try {
    const {
      filter = "today", // 'today' or 'last7days'
      page = 1,
      limit = 50,
      search = "", // Search by user name or professional name
      status = "", // Filter by call status
    } = req.query;

    const appName = req.headers["x-app-name"] ?? "feelzy";
    const appQuery = getAppQuery(appName);

    const { startDate, endDate } = getDateRange(filter);

    // Build aggregation pipeline
    const pipeline = [
      // Match calls in date range
      {
        $match: {
          call_recieved_at: {
            $gte: startDate,
            $lte: endDate,
          },
          ...appQuery,
        },
      },
      // Lookup user details
      {
        $lookup: {
          from: "users",
          localField: "user_id",
          foreignField: "user_id",
          as: "user_details",
        },
      },
      {
        $unwind: {
          path: "$user_details",
          preserveNullAndEmptyArrays: true,
        },
      },
      // Lookup professional details
      {
        $lookup: {
          from: "professionals",
          localField: "professional_id",
          foreignField: "professional_id",
          as: "professional_details",
        },
      },
      {
        $unwind: {
          path: "$professional_details",
          preserveNullAndEmptyArrays: true,
        },
      },
      // Add computed fields
      {
        $addFields: {
          user_name: "$user_details.fullname",
          user_phone: "$user_details.phone",
          professional_name: "$professional_details.fullname",
          professional_phone: "$professional_details.phone",
          formatted_duration: {
            $concat: [
              { $toString: { $ifNull: ["$call_duration", 0] } },
              " mins",
            ],
          },
          formatted_amount: {
            $concat: [
              { $toString: { $ifNull: ["$call_charged", 0] } },
              " ",
              { $ifNull: ["$currency_code", "INR"] },
            ],
          },
        },
      },
    ];

    // Add status filter if provided
    if (status && status.trim()) {
      pipeline.push({
        $match: {
          call_status: status.trim(),
        },
      });
    }

    // Add search filter if provided
    if (search && search.trim()) {
      pipeline.push({
        $match: {
          $or: [
            { user_name: { $regex: search.trim(), $options: "i" } },
            { professional_name: { $regex: search.trim(), $options: "i" } },
            { user_phone: { $regex: search.trim(), $options: "i" } },
            { professional_phone: { $regex: search.trim(), $options: "i" } },
          ],
        },
      });
    }

    // Add sorting
    pipeline.push({
      $sort: { call_recieved_at: -1 },
    });

    // Project final fields
    pipeline.push({
      $project: {
        _id: 1,
        call_id: 1,
        user_name: { $ifNull: ["$user_name", "Unknown User"] },
        user_phone: { $ifNull: ["$user_phone", "N/A"] },
        professional_name: {
          $ifNull: ["$professional_name", "Unknown Professional"],
        },
        professional_phone: { $ifNull: ["$professional_phone", "N/A"] },
        call_duration: { $ifNull: ["$call_duration", 0] },
        formatted_duration: 1,
        call_charged: { $ifNull: ["$call_charged", 0] },
        formatted_amount: 1,
        call_status: 1,
        call_type: 1,
        call_recieved_at: 1,
        call_ended_at: 1,
        billing_status: 1,
      },
    });

    // Execute aggregation with pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const calls = await CallHistory.aggregate([
      ...pipeline,
      { $skip: skip },
      { $limit: parseInt(limit) },
    ]);

    // Get total count
    const countPipeline = [
      ...pipeline.slice(0, -1), // Remove projection
      { $count: "total" },
    ];
    const countResult = await CallHistory.aggregate(countPipeline);
    const total = countResult.length > 0 ? countResult[0].total : 0;

    // Get summary statistics
    const summaryPipeline = [
      ...pipeline.slice(0, -2), // Remove sort and projection
      {
        $group: {
          _id: null,
          total_calls: { $sum: 1 },
          total_duration: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                "$call_duration",
                0,
              ],
            },
          },
          total_amount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$call_status", "accepted"] },
                    { $eq: ["$billing_status", "completed"] },
                  ],
                },
                "$call_charged",
                0,
              ],
            },
          },
          completed_calls: {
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
          ongoing_calls: {
            $sum: { $cond: [{ $eq: ["$call_status", "ongoing"] }, 1, 0] },
          },
          ringing_calls: {
            $sum: { $cond: [{ $eq: ["$call_status", "ringing"] }, 1, 0] },
          },
          decline_calls: {
            $sum: { $cond: [{ $eq: ["$call_status", "decline"] }, 1, 0] },
          },
        },
      },
    ];

    const summaryResult = await CallHistory.aggregate(summaryPipeline);
    const summary =
      summaryResult.length > 0
        ? summaryResult[0]
        : {
            total_calls: 0,
            total_duration: 0,
            total_amount: 0,
            completed_calls: 0,
            ongoing_calls: 0,
            ringing_calls: 0,
            decline_calls: 0,
          };
    res.status(200).json({
      success: true,
      data: {
        calls,
        pagination: {
          current_page: parseInt(page),
          per_page: parseInt(limit),
          total_records: total,
          total_pages: Math.ceil(total / parseInt(limit)),
        },
        summary: {
          total_calls: summary.total_calls,
          total_duration: summary.total_duration,
          total_amount: summary.total_amount,
          completed_calls: summary.completed_calls,
          ongoing_calls: summary.ongoing_calls,
          ringing_calls: summary.ringing_calls,
          decline_calls: summary.decline_calls,
          filter_applied: filter,
          status_filter: status || "all",
          date_range: { startDate, endDate },
        },
      },
    });
  } catch (error) {
    console.error("Call history live data error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
});

// ====================================
// GET AVAILABLE CALL STATUSES
// ====================================
router.get("/callhistory/statuses", async (req, res) => {
  try {
    const statuses = await CallHistory.distinct("call_status");
    res.status(200).json({
      success: true,
      data: {
        statuses: statuses.filter((status) => status), // Remove null/empty values
      },
    });
  } catch (error) {
    console.error("Get call statuses error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
});

// ====================================
// REAL-TIME DASHBOARD STATS
// ====================================
router.get("/dashboard/stats", async (req, res) => {
  try {
    const { filter = "today" } = req.query;
    const { startDate, endDate } = getDateRange(filter);

    // Get payment stats
    const paymentStats = await Payment.aggregate([
      {
        $match: {
          created_at: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          total_payments: { $sum: 1 },
          total_revenue: { $sum: "$amount" },
          successful_payments: {
            $sum: { $cond: [{ $eq: ["$payment_status", "paid"] }, 1, 0] },
          },
        },
      },
    ]);

    // Get call stats
    const callStats = await CallHistory.aggregate([
      {
        $match: {
          call_recieved_at: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          total_calls: { $sum: 1 },
          total_duration: { $sum: "$call_duration" },
          total_call_revenue: { $sum: "$call_charged" },
          completed_calls: {
            $sum: { $cond: [{ $eq: ["$call_status", "ended"] }, 1, 0] },
          },
        },
      },
    ]);

    const paymentData = paymentStats[0] || {
      total_payments: 0,
      total_revenue: 0,
      successful_payments: 0,
    };
    const callData = callStats[0] || {
      total_calls: 0,
      total_duration: 0,
      total_call_revenue: 0,
      completed_calls: 0,
    };

    res.status(200).json({
      success: true,
      data: {
        payment_stats: paymentData,
        call_stats: callData,
        combined_revenue:
          paymentData.total_revenue + callData.total_call_revenue,
        filter_applied: filter,
        date_range: { startDate, endDate },
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
});
module.exports = router;
module.exports.getTodayISTCustomRange = getTodayISTCustomRange;
