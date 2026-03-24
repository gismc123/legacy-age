import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PlayersService } from './players.service';
import { CreatePlayerDto } from './dto/create-player.dto';
import { RegisterResponseDto } from './dto/register-response.dto';
import { PlayerProfileDto } from './dto/player-profile.dto';
import { ResearchResponseDto } from './dto/research-response.dto';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';
import { JwtPayload } from '../auth/jwt.guard';

@ApiTags('players')
@Controller('v1/players')
export class PlayersController {
  constructor(private readonly playersService: PlayersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new player account with starter city and buildings' })
  @ApiCreatedResponse({
    type: RegisterResponseDto,
    description: 'Player, city, resources, and buildings created',
  })
  @ApiConflictResponse({ description: 'Username or email already taken' })
  register(@Body() dto: CreatePlayerDto) {
    return this.playersService.register(dto.username, dto.email, dto.password);
  }

  @Get('me')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated player profile' })
  @ApiOkResponse({ type: PlayerProfileDto, description: 'Player profile returned' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'Player not found' })
  async me(@CurrentPlayer() player: JwtPayload) {
    const found = await this.playersService.findById(player.sub);
    if (!found) throw new NotFoundException('Player not found');
    return found;
  }

  @Get('me/research')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all research type levels for the authenticated player' })
  @ApiOkResponse({
    type: ResearchResponseDto,
    description: 'All research types with current player levels',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  myResearch(@CurrentPlayer() player: JwtPayload) {
    return this.playersService.getMyResearch(player.sub);
  }
}
