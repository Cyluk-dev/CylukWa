import { UnauthorizedException } from '@nestjs/common';
import { AuthValidateController } from './auth-validate.controller';
import { AuthService } from './auth.service';
import { ApiKeyRole } from './entities/api-key.entity';

function createController(validateApiKey: jest.Mock): AuthValidateController {
  return new AuthValidateController({ validateApiKey } as unknown as AuthService);
}

function createApiKey() {
  return {
    isActive: true,
    role: ApiKeyRole.ADMIN,
  };
}

describe('AuthValidateController', () => {
  it('validates an X-API-Key header', async () => {
    const validateApiKey = jest.fn().mockResolvedValue(createApiKey());
    const controller = createController(validateApiKey);

    await expect(controller.validate('x-key')).resolves.toEqual({ valid: true, role: ApiKeyRole.ADMIN });
    expect(validateApiKey).toHaveBeenCalledWith('x-key');
  });

  it('validates an Authorization Bearer token', async () => {
    const validateApiKey = jest.fn().mockResolvedValue(createApiKey());
    const controller = createController(validateApiKey);

    await expect(controller.validate(undefined, 'Bearer bearer-key')).resolves.toEqual({
      valid: true,
      role: ApiKeyRole.ADMIN,
    });
    expect(validateApiKey).toHaveBeenCalledWith('bearer-key');
  });

  it('returns invalid when no key is provided directly to the controller', async () => {
    const validateApiKey = jest.fn();
    const controller = createController(validateApiKey);

    await expect(controller.validate()).resolves.toEqual({ valid: false });
    expect(validateApiKey).not.toHaveBeenCalled();
  });

  it('returns invalid when validation throws', async () => {
    const validateApiKey = jest.fn().mockRejectedValue(new UnauthorizedException('Invalid API key'));
    const controller = createController(validateApiKey);

    await expect(controller.validate('bad-key')).resolves.toEqual({ valid: false });
  });
});
