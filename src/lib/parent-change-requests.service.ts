import api from './api';
import type { NoticeChange } from '@/components/notice-check';
import type { NoticePreview } from '@/lib/notice-previews';

export const parentChangeRequestsService = {
  async listRequests() {
    const response = await api.get('/v1/parent-change-requests');
    return response.data;
  },

  /** TAFSD-870: the message this decision would send. */
  async noticePreview(id: number, data: { status: 'APPROVED' | 'REJECTED'; comment?: string; approved_fields?: string[] }): Promise<NoticePreview> {
    const response = await api.post(`/v1/parent-change-requests/${id}/notice-preview`, data);
    return response.data?.data ?? response.data;
  },

  async processRequest(
    id: number,
    data: {
      status: 'APPROVED' | 'REJECTED';
      comment?: string;
      approved_fields?: string[];
    } & NoticeChange,
  ) {
    const response = await api.patch(`/v1/parent-change-requests/${id}/process`, data);
    return response.data;
  },
};
