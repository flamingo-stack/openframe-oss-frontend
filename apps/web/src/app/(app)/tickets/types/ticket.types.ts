// Ticket system types matching the backend GraphQL schema (openframe-saas-ai-agent)

import type { DialogOwnerEnum, Machine } from './dialog.types';

export type TicketStatus = 'ACTIVE' | 'TECH_REQUIRED' | 'ON_HOLD' | 'RESOLVED' | 'ARCHIVED';

export interface TicketOwner {
  type: DialogOwnerEnum;
  machineId?: string;
  /** Resolved from the device registry for a CLIENT owner — the machine that opened the ticket. */
  machine?: Machine;
  userId?: string;
}

export interface TicketUserInfo {
  id: string;
  firstName: string;
  lastName: string;
}

export interface TicketImage {
  imageUrl: string;
  sourceType: string;
  hash?: string;
}

export interface TicketAttachment {
  id: string;
  ticketId: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  thumbnailUrl?: string;
  uploadedAt: string;
  uploadedBy: string;
  uploader?: TicketUserInfo;
}

export interface TempAttachment {
  id: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  uploadUrl: string;
  createdAt: string;
}

export interface TicketNote {
  id: string;
  ticketId: string;
  content: string;
  authorId: string;
  author?: TicketUserInfo;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeBaseArticle {
  id: string;
  title: string;
  description?: string;
  category?: string;
  status: 'DRAFT' | 'PUBLISHED';
  createdAt: string;
}

export interface TicketStatusRef {
  id: string;
  name: string;
  color: string;
}

export interface Ticket {
  id: string;
  ticketNumber: number;
  title: string;
  description?: string;
  status: TicketStatus;
  statusDefinition?: TicketStatusRef & { kind: string };
  availableTransitions?: TicketStatusRef[];
  // Latest pending tool-approval request (locks Tech Required status changes).
  pendingApproval?: { id: string; approvalType?: string } | null;
  creationSource?: string;
  owner: TicketOwner;
  deviceId?: string;
  deviceHostname?: string;
  organizationId?: string;
  organizationName?: string;
  reporterId?: string;
  reporterName?: string;
  assignedTo?: string;
  assignedName?: string;
  assignee?: TicketUserInfo;
  assigneeImage?: TicketImage;
  reporterImage?: TicketImage;
  organizationImage?: TicketImage;
  tags: Array<{ id: string; key: string; color?: string }>;
  attachments: TicketAttachment[];
  notes: TicketNote[];
  linkedArticles?: KnowledgeBaseArticle[];
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

// GraphQL payload types
export interface UserError {
  /** Machine-readable code (`ChatUserError.code`); only the documents that select it carry it. */
  code?: string | null;
  field?: string[];
  message: string;
}

export interface TicketPayload {
  ticket: Ticket | null;
  userErrors: UserError[];
}

export interface TempAttachmentPayload {
  tempAttachment: TempAttachment | null;
  userErrors: UserError[];
}

export interface TicketAttachmentUploadPayload {
  attachment: TicketAttachment | null;
  uploadUrl: string | null;
  userErrors: UserError[];
}

export interface DeletePayload {
  userErrors: UserError[];
}

// Mutation input types
export interface CreateTicketInput {
  title: string;
  description?: string;
  statusId?: string;
  deviceId?: string;
  organizationId?: string;
  assigneeId?: string;
  /** Raw insight id when the ticket is filed from an incident; links the two on create. */
  insightId?: string;
  /** Raw insight group id when the incident is a group; links the ticket to the whole incident. */
  insightGroupId?: string;
  /** The ticket's related devices (global or raw `Machine` ids), at most `MAX_TICKET_DEVICES`. */
  assignedDeviceIds?: string[];
  tagIds?: string[];
  linkedArticleIds?: string[];
  tempAttachmentIds?: string[];
  /** The person who raised the ticket: a profile id at the ticket's customer (client identity, A5). Sent only when set. */
  requesterId?: string;
}

export interface UpdateTicketInput {
  id: string;
  title?: string;
  description?: string;
  deviceId?: string | null;
  organizationId?: string | null;
  assigneeId?: string | null;
  /** Another requester (a profile id), null to clear, left out to keep whom the ticket has (client identity). */
  requesterId?: string | null;
  tagIds?: string[];
  tempAttachmentIds?: string[];
}

export interface AssignTicketInput {
  id: string;
  assigneeId: string;
}

export interface TicketIdInput {
  id: string;
}
