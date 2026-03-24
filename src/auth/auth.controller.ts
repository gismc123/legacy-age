import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { LogoutDto } from './dto/logout.dto';
import { TokenPairDto } from './dto/token-pair.dto';

@ApiTags('auth')
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with username and password and receive a JWT pair' })
  @ApiOkResponse({ type: TokenPairDto, description: 'JWT access + refresh token pair issued' })
  @ApiBadRequestResponse({ description: 'Validation error in request body' })
  @ApiUnauthorizedResponse({ description: 'Invalid username or password' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.username, dto.password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate JWT pair using a valid refresh token' })
  @ApiOkResponse({
    type: TokenPairDto,
    description: 'New JWT access + refresh token pair issued; old refresh token revoked',
  })
  @ApiBadRequestResponse({ description: 'Validation error in request body' })
  @ApiUnauthorizedResponse({ description: 'Refresh token not found or expired' })
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a refresh token and invalidate the session' })
  @ApiNoContentResponse({ description: 'Refresh token revoked; no body returned' })
  @ApiBadRequestResponse({ description: 'Validation error in request body' })
  async logout(@Body() dto: LogoutDto): Promise<void> {
    await this.authService.logout(dto.refreshToken);
  }
}
