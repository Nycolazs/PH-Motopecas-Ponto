import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { UserRole } from '@ph-ponto/shared';
import { Transform } from 'class-transformer';
import { IsString, IsUUID, Length, MaxLength, MinLength } from 'class-validator';

export class VerifyIdentityDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  public userId!: string;

  @ApiProperty({ format: 'password', minLength: 1, maxLength: 256, writeOnly: true })
  @IsString()
  @Length(1, 256)
  public password!: string;
}

export class IdentityUserViewDto {
  @ApiProperty({ format: 'uuid' })
  public id!: string;

  @ApiProperty({ example: 'João da Silva' })
  public name!: string;

  @ApiProperty({ example: 'joao' })
  public login!: string;

  @ApiProperty({ enum: ['ADMIN', 'EMPLOYEE'] })
  public role!: UserRole;

  @ApiProperty({ description: 'A pessoa pode entrar: ativa e com acesso liberado.' })
  public active!: boolean;

  @ApiProperty({ description: 'Muda sempre que a senha muda. Compare por diferente.' })
  public credentialVersion!: number;
}

export class IdentityUserListViewDto {
  @ApiProperty({ format: 'date-time' })
  public generatedAt!: string;

  @ApiProperty({ type: [IdentityUserViewDto] })
  public users!: IdentityUserViewDto[];
}

export class IdentityVerificationViewDto {
  @ApiProperty()
  public valid!: boolean;

  @ApiPropertyOptional({ enum: ['INVALID_CREDENTIALS', 'INACTIVE'] })
  public reason?: 'INVALID_CREDENTIALS' | 'INACTIVE';

  @ApiPropertyOptional({ type: IdentityUserViewDto })
  public user?: IdentityUserViewDto;
}

export class CreateIdentityClientDto {
  @ApiProperty({ example: 'Sistema de vendas', minLength: 2, maxLength: 80 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  public name!: string;
}

export class IdentityClientActorViewDto {
  @ApiProperty({ format: 'uuid' })
  public id!: string;

  @ApiProperty()
  public name!: string;
}

export class IdentityClientViewDto {
  @ApiProperty({ format: 'uuid' })
  public id!: string;

  @ApiProperty()
  public name!: string;

  @ApiProperty({ description: 'Começo da chave, só para reconhecê-la.' })
  public keyPrefix!: string;

  @ApiProperty({ type: IdentityClientActorViewDto })
  public createdBy!: IdentityClientActorViewDto;

  @ApiProperty({ format: 'date-time' })
  public createdAt!: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  public lastUsedAt!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  public revokedAt!: string | null;

  @ApiProperty({ type: IdentityClientActorViewDto, nullable: true })
  public revokedBy!: IdentityClientActorViewDto | null;
}

export class CreatedIdentityClientViewDto {
  @ApiProperty({ type: IdentityClientViewDto })
  public client!: IdentityClientViewDto;

  @ApiProperty({ description: 'Chave completa. Mostrada somente nesta resposta.' })
  public key!: string;
}
