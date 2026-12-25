const { z } = require('zod');

function isValidTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const scheduleIdParamSchema = z
  .object({
    id: z.string().uuid('Invalid schedule ID'),
  })
  .strict();

const peerIdParamSchema = z
  .object({
    peerId: z.string().uuid('Invalid peer ID'),
  })
  .strict();

const timezoneSchema = z
  .string()
  .trim()
  .min(2, 'Timezone must be at least 2 characters')
  .max(64, 'Timezone is too long')
  .refine(isValidTimeZone, { message: 'Invalid IANA timezone' });

const isoDateTimeWithOffset = z.string().datetime({
  offset: true,
  message: 'Time must be a valid ISO 8601 datetime with timezone offset',
});

const baseScheduleFields = {
  category: z.string().trim().min(1, 'Category is required').max(100, 'Category is too long'),
  startTime: isoDateTimeWithOffset,
  endTime: isoDateTimeWithOffset,
  dayPattern: z.string().trim().max(64, 'Day pattern is too long').nullable().optional(),
  timezone: timezoneSchema.default('Asia/Kolkata'),
  approximate: z.boolean().default(false),
};

const createScheduleSchema = z
  .object(baseScheduleFields)
  .strict()
  .refine((value) => new Date(value.endTime) > new Date(value.startTime), {
    message: 'endTime must be after startTime',
  });

const updateScheduleSchema = z
  .object({
    category: baseScheduleFields.category.optional(),
    startTime: baseScheduleFields.startTime.optional(),
    endTime: baseScheduleFields.endTime.optional(),
    dayPattern: baseScheduleFields.dayPattern,
    timezone: timezoneSchema.optional(),
    approximate: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one schedule field is required',
  })
  .refine(
    (value) => {
      if (!value.startTime || !value.endTime) return true;
      return new Date(value.endTime) > new Date(value.startTime);
    },
    { message: 'endTime must be after startTime' },
  );

module.exports = {
  createScheduleSchema,
  updateScheduleSchema,
  scheduleIdParamSchema,
  peerIdParamSchema,
  isValidTimeZone,
};
