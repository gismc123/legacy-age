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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlayersService } from './players.service';
import { CreatePlayerDto } from './dto/create-player.dto';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';
import { JwtPayload } from '../auth/jwt.guard';

@ApiTags('players')
@Controller('v1/players')
export class PlayersController {
  constructor(private readonly playersService: PlayersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register player + city + buildings atomically' })
  register(@Body() dto: CreatePlayerDto) {
    return this.playersService.register(dto.username, dto.email, dto.password);
  }

  @Get('me')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Own player profile' })
  async me(@CurrentPlayer() player: JwtPayload) {
    const found = await this.playersService.findById(player.sub);
    if (!found) throw new NotFoundException('Player not found');
    return found;
  }

  @Get('me/research')
  @UseGuards(JwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'All research levels for the authenticated player' })
  myResearch(@CurrentPlayer() player: JwtPayload) {
    return this.playersService.getMyResearch(player.sub);
  }
}
