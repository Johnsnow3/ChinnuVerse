import { z } from "zod";

export const v1ChannelItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional().default("General"),
  language: z.string().optional().default("Multi"),
  logo: z.string().nullable().optional(),
  tags: z.array(z.string()).optional().default([]),
  // Ignored during normalization (never loaded/rendered in UI)
  embed: z.string().optional(),
  watch: z.string().optional(),
});

export const v1ChannelsResponseSchema = z.object({
  count: z.number().int().nonnegative().optional(),
  languages: z.array(z.string()).optional().default([]),
  categories: z.array(z.string()).optional().default([]),
  channels: z.array(v1ChannelItemSchema),
});

export const v1DrmSchema = z
  .object({
    type: z.string(),
    keyId: z.string(),
    key: z.string(),
  })
  .nullable()
  .optional();

export const v1ChannelResolverSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  category: z.string().optional(),
  language: z.string().optional(),
  logo: z.string().nullable().optional(),
  sources: z.array(z.string()).optional(),
  drm: v1DrmSchema,
  embed: z.string().optional(),
  watch: z.string().optional(),
});

export const v1GuideProgrammeSchema = z.object({
  title: z.string().min(1),
  start: z.number(),
  stop: z.number(),
  startTime: z.string().optional(),
  stopTime: z.string().optional(),
  desc: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  image: z.string().nullable().optional(),
});

export const v1GuideResponseSchema = z.object({
  channelId: z.string().optional(),
  nowPlaying: v1GuideProgrammeSchema.nullable().optional(),
  upNext: v1GuideProgrammeSchema.nullable().optional(),
  upcoming: z.array(v1GuideProgrammeSchema).optional().default([]),
  guide: z.array(v1GuideProgrammeSchema).optional().default([]),
});

export const v2ChannelItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional(),
  language: z.string().optional(),
  logo: z.string().nullable().optional(),
  stream: z.string().optional(),
  watch: z.string().optional(),
  embed: z.string().optional(),
});

export const v2ChannelsResponseSchema = z.object({
  version: z.number().optional(),
  count: z.number().int().nonnegative().optional(),
  channels: z.array(v2ChannelItemSchema),
});

export const v2ServerSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.string().optional().default("hls"),
  playable: z.string().min(1),
});

export const v2ChannelResolverSchema = z.object({
  version: z.number().optional(),
  id: z.string().min(1),
  name: z.string().optional(),
  servers: z.array(v2ServerSchema).optional().default([]),
  watch: z.string().optional(),
  embed: z.string().optional(),
});
