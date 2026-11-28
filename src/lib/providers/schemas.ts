import { z } from "zod";

/**
 * Zod schemas matching the empirically verified MovieBox & JSMovieBox M0 contracts.
 */

export const upstreamImageSchema = z
  .object({
    url: z.string().optional().default(""),
    width: z.number().optional(),
    height: z.number().optional(),
    blurHash: z.string().nullable().optional(),
    avgHueDark: z.string().nullable().optional(),
  })
  .passthrough();

export const upstreamTrailerSchema = z
  .object({
    videoAddress: z
      .object({
        url: z.string().optional().default(""),
        duration: z.number().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    cover: upstreamImageSchema.nullable().optional(),
  })
  .passthrough();

export const upstreamSubjectSchema = z
  .object({
    subjectId: z.union([z.string(), z.number()]).transform(String),
    subjectType: z.number().optional().default(0),
    title: z.string().optional().default("Untitled"),
    description: z.string().nullable().optional().default(""),
    releaseDate: z.string().nullable().optional().default(""),
    duration: z.number().nullable().optional().default(0),
    genre: z.string().nullable().optional().default(""),
    cover: upstreamImageSchema.nullable().optional(),
    stills: upstreamImageSchema.nullable().optional(),
    countryName: z.string().nullable().optional().default(""),
    imdbRatingValue: z
      .union([z.string(), z.number()])
      .nullable()
      .optional()
      .transform((v) => (v === null || v === undefined ? "" : String(v))),
    imdbRatingCount: z.number().nullable().optional().default(0),
    subtitles: z.string().nullable().optional().default(""),
    hasResource: z.boolean().nullable().optional().default(false),
    detailPath: z.string().nullable().optional().default(""),
    trailer: upstreamTrailerSchema.nullable().optional(),
    isPornographic: z.boolean().nullable().optional(),
    webHighRisk: z.boolean().nullable().optional(),
  })
  .passthrough();

export type UpstreamSubject = z.infer<typeof upstreamSubjectSchema>;

export const upstreamStarSchema = z
  .object({
    staffId: z.union([z.string(), z.number()]).transform(String),
    staffType: z.number().optional().default(1),
    name: z.string().optional().default(""),
    character: z.string().nullable().optional().default(""),
    avatarUrl: z.string().nullable().optional(),
  })
  .passthrough();

export const upstreamSeasonSchema = z
  .object({
    se: z.number(),
    maxEp: z.number().optional().default(0),
    allEp: z.string().nullable().optional().default(""),
    resolutions: z
      .array(
        z.object({
          resolution: z.number(),
          epNum: z.number().optional().default(0),
        })
      )
      .optional()
      .default([]),
  })
  .passthrough();

export const upstreamHomepageSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        platformList: z
          .array(z.object({ name: z.string() }).passthrough())
          .optional()
          .default([]),
        operatingList: z
          .array(
            z
              .object({
                type: z.string(),
                position: z.number().optional(),
                title: z.string().optional().default(""),
                subjects: z.array(upstreamSubjectSchema).nullable().optional(),
                banner: z
                  .object({
                    items: z
                      .array(
                        z
                          .object({
                            id: z.union([z.string(), z.number()]).optional(),
                            title: z.string().optional(),
                            image: upstreamImageSchema.nullable().optional(),
                            subjectId: z.union([z.string(), z.number()]).optional(),
                            subjectType: z.number().optional(),
                            detailPath: z.string().optional(),
                            subject: upstreamSubjectSchema.nullable().optional(),
                          })
                          .passthrough()
                      )
                      .optional()
                      .default([]),
                  })
                  .nullable()
                  .optional(),
                customData: z
                  .object({
                    items: z
                      .array(
                        z
                          .object({
                            subject: upstreamSubjectSchema.nullable().optional(),
                          })
                          .passthrough()
                      )
                      .optional()
                      .default([]),
                  })
                  .nullable()
                  .optional(),
              })
              .passthrough()
          )
          .optional()
          .default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamTrendingSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        subjectList: z.array(upstreamSubjectSchema).optional().default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamPopularSearchesSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        everyoneSearch: z
          .array(z.object({ title: z.string() }).passthrough())
          .optional()
          .default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamSearchSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        pager: z
          .object({
            hasMore: z.boolean().optional().default(false),
            page: z.union([z.string(), z.number()]).optional().default(1),
            perPage: z.union([z.string(), z.number()]).optional().default(10),
            totalCount: z.number().optional().default(0),
          })
          .passthrough()
          .optional(),
        items: z.array(upstreamSubjectSchema).optional().default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamSuggestionsSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        items: z
          .array(
            z
              .object({
                type: z.number().optional(),
                word: z.string(),
                subject: upstreamSubjectSchema.nullable().optional(),
              })
              .passthrough()
          )
          .optional()
          .default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamItemDetailsSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        subject: upstreamSubjectSchema,
        stars: z.array(upstreamStarSchema).nullable().optional().default([]),
        resource: z
          .object({
            seasons: z.array(upstreamSeasonSchema).nullable().optional().default([]),
          })
          .passthrough()
          .nullable()
          .optional(),
        metadata: z
          .object({
            keyWords: z.string().nullable().optional().default(""),
          })
          .passthrough()
          .nullable()
          .optional(),
        isForbid: z.boolean().nullable().optional().default(false),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamRecommendationsSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        items: z.array(upstreamSubjectSchema).optional().default([]),
      })
      .passthrough(),
  })
  .passthrough();

const upstreamStreamItemSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    format: z.string().optional().default("MP4"),
    url: z.string().optional().default(""),
    resolutions: z.union([z.string(), z.number()]).optional(),
    size: z.union([z.string(), z.number()]).optional(),
    duration: z.number().optional(),
    codecName: z.string().nullable().optional(),
  })
  .passthrough();

const upstreamDownloadItemSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    format: z.string().optional().default("MP4"),
    url: z.string().optional().default(""),
    streamUrl: z.string().optional().default(""),
    downloadUrl: z.string().optional().default(""),
    download_url: z.string().optional().default(""),
    resolution: z.union([z.number(), z.string()]).optional(),
    size: z.union([z.string(), z.number()]).optional(),
    duration: z.number().optional(),
    codecName: z.string().nullable().optional(),
    vipLocked: z.boolean().optional().default(false),
  })
  .passthrough();

const upstreamCaptionItemSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    lan: z.string().optional().default("und"),
    lanName: z.string().optional().default(""),
    url: z.string().optional().default(""),
    size: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export const upstreamStreamBlockSchema = z
  .object({
    code: z.number().optional(),
    data: z
      .object({
        streams: z.array(upstreamStreamItemSchema).optional().default([]),
        dash: z.array(upstreamStreamItemSchema).optional().default([]),
        hls: z.array(upstreamStreamItemSchema).optional().default([]),
        limited: z.boolean().optional().default(false),
        hasResource: z.boolean().optional().default(false),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const upstreamDownloadBlockSchema = z
  .object({
    code: z.number().optional(),
    data: z
      .object({
        downloads: z.array(upstreamDownloadItemSchema).optional().default([]),
        captions: z.array(upstreamCaptionItemSchema).optional().default([]),
        limited: z.boolean().optional().default(false),
        hasResource: z.boolean().optional().default(false),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const upstreamMediaSchema = z
  .object({
    status: z.literal("success"),
    data: z
      .object({
        downloads: upstreamDownloadBlockSchema.optional(),
        subtitles: upstreamDownloadBlockSchema.optional(),
        stream: upstreamStreamBlockSchema.optional(),
      })
      .passthrough(),
  })
  .passthrough();

export const upstreamSubtitlesResponseSchema = z
  .object({
    status: z.literal("success"),
    data: upstreamDownloadBlockSchema,
  })
  .passthrough();
