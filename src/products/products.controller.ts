import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { IncludeInactiveQueryDto } from '../common/dto/include-inactive-query.dto';
import { SetActiveDto } from '../common/dto/set-active.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Roles } from '../auth/decorators/roles.decorator';

@SkipThrottle()
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Roles('manager', 'analyst', 'director', 'admin')
  @Post()
  create(@Body() createProductDto: CreateProductDto) {
    return this.productsService.create(createProductDto);
  }

  @Get()
  findAll(@Query() query: IncludeInactiveQueryDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Get(':id/impact')
  impact(@Param('id', ParseIdPipe) id: number) {
    return this.productsService.impact(id);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id')
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateProductDto: UpdateProductDto,
  ) {
    return this.productsService.update(id, updateProductDto);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id/active')
  setActive(
    @Param('id', ParseIdPipe) id: number,
    @Body() { active }: SetActiveDto,
  ) {
    return this.productsService.setActive(id, active);
  }

  @Roles('manager', 'director', 'admin')
  @Delete(':id')
  remove(@Param('id', ParseIdPipe) id: number) {
    return this.productsService.remove(id);
  }
}
