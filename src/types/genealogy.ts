export type UserRole = 'admin' | 'editor' | 'viewer';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type GenderOption = 'female' | 'male' | 'non_binary' | 'unspecified';

export type ParentRole =
  | 'father'
  | 'mother'
  | 'parent'
  | 'adoptive_father'
  | 'adoptive_mother'
  | 'adoptive_parent';

export type UnionType = 'marriage' | 'partnership' | 'other';
export type UnionStatus = 'active' | 'ended' | 'widowed';

export type SiblingType = 'full' | 'half' | 'adoptive' | 'other';

export type StoryCategory =
  | 'ancestor_story'
  | 'anecdote'
  | 'milestone'
  | 'special_date'
  | 'document'
  | 'history';

export type MediaType = 'photo' | 'document';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  approval_status?: ApprovalStatus;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type EdgeCurveStyle = 'smoothstep' | 'default' | 'straight' | 'step';

export interface TreeEdgePref {
  sourceHandle?: string;
  targetHandle?: string;
  edgeType?: EdgeCurveStyle;
}

export interface TreeLayoutState {
  positions: Record<string, { x: number; y: number }>;
  edgePrefs: Record<string, TreeEdgePref>;
}

export interface FamilySettings {
  id: number;
  family_name: string;
  motto: string;
  description: string;
  default_signup_role: 'editor' | 'viewer';
  allowed_email_domains?: string[];
  session_idle_minutes?: number;
  tree_layout?: TreeLayoutState;
  last_backup_at: string | null;
  updated_at: string;
}

export interface AuthPolicyInfo {
  registrationEnabled?: boolean;
  allowedDomains: string[];
  sessionIdleMinutes: number;
  emailConfigured: boolean;
  emailProvider: 'resend' | 'smtp' | null;
  hasExistingAdmin: boolean;
  securitySchemaReady: boolean;
}

export interface RegistrationRequestSummary {
  id: string;
  email: string;
  full_name: string;
  status: 'awaiting_pin' | 'pending_admin' | 'approved' | 'rejected';
  pin_verified_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string;
  created_at: string;
}

export interface SecurityAuditLog {
  id: string;
  event_type: string;
  severity: 'info' | 'warning' | 'critical';
  actor_id: string | null;
  actor_email: string | null;
  target_email: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  gender: GenderOption | null;
  birth_date: string | null;
  birth_place: string | null;
  death_date: string | null;
  death_place: string | null;
  is_living: boolean;
  avatar_url: string | null;
  biography: string;
  notes: string;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ParentChildRelation {
  id: string;
  parent_id: string;
  child_id: string;
  relation_role: ParentRole;
  is_sample: boolean;
  created_at: string;
}

export interface UnionRelation {
  id: string;
  partner_a_id: string;
  partner_b_id: string;
  union_type: UnionType;
  status: UnionStatus;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  notes: string;
  is_sample: boolean;
  created_at: string;
}

export interface SiblingRelation {
  id: string;
  person_a_id: string;
  person_b_id: string;
  sibling_type: SiblingType;
  is_sample: boolean;
  created_at: string;
}

export interface Story {
  id: string;
  title: string;
  category: StoryCategory;
  event_date: string | null;
  location: string | null;
  summary: string;
  content: string;
  cover_url: string | null;
  is_sample: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  member_ids?: string[];
}

export interface MediaAsset {
  id: string;
  title: string;
  description: string;
  media_type: MediaType;
  storage_path: string | null;
  file_url: string;
  mime_type: string | null;
  captured_date: string | null;
  location: string | null;
  story_id: string | null;
  is_sample: boolean;
  uploaded_by: string | null;
  created_at: string;
  deleted_at: string | null;
  member_ids?: string[];
}

export interface TreeDataset {
  persons: Person[];
  parentChildRelations: ParentChildRelation[];
  unions: UnionRelation[];
  siblingRelations: SiblingRelation[];
  generationsByPersonId: Record<string, number>;
  generationsCount: number;
  hasSampleData: boolean;
  settings: FamilySettings;
  treeLayout?: TreeLayoutState;
}

export interface DashboardSummary {
  totalPersons: number;
  generationsCount: number;
  totalPhotos: number;
  totalDocuments: number;
  totalStories: number;
  hasSampleData: boolean;
  recentPersons: Person[];
  upcomingBirthdays: Array<{
    person: Person;
    daysUntil: number;
    turningAge: number | null;
    nextBirthdayLabel: string;
  }>;
  recentStories: Story[];
}

export interface HealthStatus {
  configured: boolean;
  schemaReady: boolean;
  hasServiceRole: boolean;
  emailConfigured?: boolean;
  emailProvider?: 'resend' | 'smtp' | null;
  securitySchemaReady?: boolean;
  missingVars: string[];
  message: string;
}

export type TreeFocusMode = 'all' | 'ancestors' | 'descendants' | 'branch';
