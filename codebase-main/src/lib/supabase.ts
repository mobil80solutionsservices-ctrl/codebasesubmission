import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          account_type: 'individual' | 'organization';
          subscription_plan: string;
          subscription_status: string;
          subscription_renewal_date: string | null;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at'>;
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          owner_id: string;
          created_at: string;
        };
      };
      organization_members: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          role: 'admin' | 'contributor' | 'viewer';
          invited_by: string | null;
          joined_at: string;
        };
      };
      projects: {
        Row: {
          id: string;
          name: string;
          alias: string;
          owner_id: string;
          organization_id: string | null;
          uploaded_at: string;
          file_count: number;
        };
      };
      code_files: {
        Row: {
          id: string;
          project_id: string;
          file_path: string;
          language: string;
          code_content: string;
          summary: string;
          component_type: string;
          tags: string[];
          indexed_at: string;
        };
      };
      chat_sessions: {
        Row: {
          id: string;
          user_id: string;
          organization_id: string | null;
          created_at: string;
        };
      };
      chat_messages: {
        Row: {
          id: string;
          session_id: string;
          role: 'user' | 'assistant';
          content: string;
          context_projects: string[];
          created_at: string;
        };
      };
    };
  };
};
