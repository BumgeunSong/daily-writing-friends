import { describe, expect, it } from 'vitest';
import { PostVisibility } from '@/post/model/Post';
import {
  canParticipateInPost,
  DEFAULT_POST_VISIBILITY,
  isPostVisibility,
  isReadableWithoutBoardAccess,
  POST_VISIBILITY_COPY,
  POST_VISIBILITY_ORDER,
  requiresWidenConfirmation,
} from './postVisibility';

describe('postVisibility', () => {
  it('defaults to board (같은 기수만)', () => {
    expect(DEFAULT_POST_VISIBILITY).toBe(PostVisibility.BOARD);
  });

  it('has copy for every visibility, in widest-first order', () => {
    expect(POST_VISIBILITY_ORDER).toEqual([PostVisibility.MEMBERS, PostVisibility.BOARD, PostVisibility.PRIVATE]);
    for (const visibility of POST_VISIBILITY_ORDER) {
      expect(POST_VISIBILITY_COPY[visibility].label).not.toBe('');
    }
    expect(POST_VISIBILITY_COPY[PostVisibility.MEMBERS].label).toBe('모든 회원');
    expect(POST_VISIBILITY_COPY[PostVisibility.BOARD].label).toBe('같은 기수만');
    expect(POST_VISIBILITY_COPY[PostVisibility.PRIVATE].label).toBe('나만');
  });

  describe('isPostVisibility', () => {
    it.each(['members', 'board', 'private'])('accepts %s', (value) => {
      expect(isPostVisibility(value)).toBe(true);
    });
    it.each(['public', '', null, undefined, 1])('rejects %s', (value) => {
      expect(isPostVisibility(value)).toBe(false);
    });
  });

  describe('requiresWidenConfirmation', () => {
    it.each([PostVisibility.MEMBERS, PostVisibility.BOARD])('asks when widening private to %s', (to) => {
      expect(requiresWidenConfirmation(PostVisibility.PRIVATE, to)).toBe(true);
    });
    it('does not ask when staying private', () => {
      expect(requiresWidenConfirmation(PostVisibility.PRIVATE, PostVisibility.PRIVATE)).toBe(false);
    });
    it.each([
      [PostVisibility.BOARD, PostVisibility.MEMBERS],
      [PostVisibility.MEMBERS, PostVisibility.BOARD],
      [PostVisibility.BOARD, PostVisibility.PRIVATE],
      [PostVisibility.MEMBERS, PostVisibility.PRIVATE],
    ])('does not ask for %s -> %s', (from, to) => {
      expect(requiresWidenConfirmation(from, to)).toBe(false);
    });
  });

  describe('isReadableWithoutBoardAccess', () => {
    it('is true only for members', () => {
      expect(isReadableWithoutBoardAccess(PostVisibility.MEMBERS)).toBe(true);
      expect(isReadableWithoutBoardAccess(PostVisibility.BOARD)).toBe(false);
      expect(isReadableWithoutBoardAccess(PostVisibility.PRIVATE)).toBe(false);
    });
  });

  describe('canParticipateInPost', () => {
    it('allows the author or a board member, nobody else', () => {
      expect(canParticipateInPost({ isAuthor: true, hasBoardAccess: false })).toBe(true);
      expect(canParticipateInPost({ isAuthor: false, hasBoardAccess: true })).toBe(true);
      expect(canParticipateInPost({ isAuthor: false, hasBoardAccess: false })).toBe(false);
    });
  });
});
