/**
 * Test version-1 command doesn't duplicate output
 */
import { describe, it, expect } from 'vitest';
import { executeCliOption, createTerminalSession } from '@core/cli';
import { createInitialRouterState } from '@core/cliMenu';
import { createPhysicalAssignment } from '@core/scenario';

describe('CLI Version 1 Command', () => {
  const seed = 12345;
  const physicalAssignment = createPhysicalAssignment(seed);

  it('should not duplicate version 1 command echo', () => {
    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';

    const session = createTerminalSession('R1', routerState);
    session.mode = 'config-router';

    // Execute version 1 command
    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'version-1',
      physicalAssignment,
      null
    );

    console.log('Output lines:', result.newSession.output);

    // Count how many times "version 1" appears in output
    const versionLines = result.newSession.output.filter(l => l.includes('version 1'));
    console.log('Version lines:', versionLines);

    // Should only appear once (the command echo)
    expect(versionLines.length).toBe(1);
    // Should be the command with prompt
    expect(versionLines[0]).toContain('TestRouter(config-router)#version 1');
  });
});