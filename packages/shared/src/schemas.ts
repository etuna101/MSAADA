import { z } from 'zod';

export const SendReplyRequestSchema = z
  .object({
    conversationId: z.string().uuid('Invalid conversationId'),
    mode: z.enum(['text', 'template']).default('text'),
    body: z.string().trim().min(1, 'Message cannot be empty').max(4096).optional(),
    templateName: z.string().trim().min(1).max(128).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'text' && (!val.body || val.body.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Message body is required for text mode',
        path: ['body'],
      });
    }
  });

export type SendReplyRequest = z.infer<typeof SendReplyRequestSchema>;

export const VerifiedResourceUpdateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body_en: z.string().trim().min(10).max(2000),
  body_sw: z.string().trim().min(10).max(2000),
  source_name: z.string().trim().min(2).max(160),
  reviewed_by: z.string().trim().min(2).max(120),
  active: z.boolean(),
});

export type VerifiedResourceUpdate = z.infer<typeof VerifiedResourceUpdateSchema>;

export const ServiceDirectoryUpdateSchema = z.object({
  name: z.string().trim().min(2).max(140),
  type: z.string().trim().min(2).max(60),
  phone: z.string().trim().min(3).max(60),
  hours: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(180),
  active: z.boolean(),
  sort_order: z.number().int().min(0).max(1000),
});

export type ServiceDirectoryUpdate = z.infer<typeof ServiceDirectoryUpdateSchema>;

export const ServiceHoursConfigSchema = z.object({
  timezone: z.string().min(1),
  days: z.array(z.number().int().min(1).max(7)).min(1),
  openHour: z.number().int().min(0).max(23),
  openMinute: z.number().int().min(0).max(59),
  closeHour: z.number().int().min(0).max(23),
  closeMinute: z.number().int().min(0).max(59),
  displayLabel: z.string().min(1).max(120),
});

export const WhatsAppInboundMessageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(6),
  timestamp: z.string(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  interactive: z
    .object({
      type: z.enum(['button_reply', 'list_reply']),
      button_reply: z.object({ id: z.string(), title: z.string() }).optional(),
      list_reply: z
        .object({ id: z.string(), title: z.string(), description: z.string().optional() })
        .optional(),
    })
    .optional(),
  button: z.object({ payload: z.string(), text: z.string() }).optional(),
});

export type WhatsAppInboundMessage = z.infer<typeof WhatsAppInboundMessageSchema>;

export const WhatsAppWebhookPayloadSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      id: z.string().optional(),
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            messaging_product: z.literal('whatsapp').optional(),
            metadata: z
              .object({
                display_phone_number: z.string().optional(),
                phone_number_id: z.string().optional(),
              })
              .optional(),
            messages: z.array(WhatsAppInboundMessageSchema).optional(),
            statuses: z.array(z.record(z.unknown())).optional(),
          }),
        }),
      ),
    }),
  ),
});

export type WhatsAppWebhookPayload = z.infer<typeof WhatsAppWebhookPayloadSchema>;
